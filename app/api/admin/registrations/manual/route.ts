import { connection, NextResponse } from "next/server";
import { z } from "zod";
import EventRegistration from "@/models/EventRegistration";
import Event from "@/models/Event";
import Participant from "@/models/Participant";
import EventCollegeQuota from "@/models/EventCollegeQuota";
import { requirePermission } from "@/src/lib/authorization";
import { SYMPOSIUM_EVENTS } from "@/src/data/events";
import {
  createOrFindParticipant,
  createRegistrationReference,
  normalizeIndianMobile,
  normalizeKey,
  normalizeRegistrationEmail,
  normalizeRegisterNumber,
} from "@/src/lib/public-registration";
import { ensureEventRegistrationSettings } from "@/src/lib/event-registration-settings";

const schema = z.object({
  eventSlug: z.string().trim().min(2).max(80),
  source: z.enum(["manual", "onsite"]),
  college: z.string().trim().min(2).max(180),
  city: z.string().trim().min(2).max(100),
  department: z.string().trim().min(2).max(120),
  note: z.string().trim().max(500).optional().default(""),
  members: z.array(z.object({
    name: z.string().trim().min(2).max(100),
    mobile: z.string().trim().min(10).max(20),
    email: z.string().trim().email().max(254),
    registerNumber: z.string().trim().min(1).max(60),
  })).min(1).max(3),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("registrations:manage");
    await ensureEventRegistrationSettings();
    const records = await Event.find({ slug: { $in: SYMPOSIUM_EVENTS.map((item) => item.slug) } })
      .select("slug status")
      .lean();
    const bySlug = new Map(records.map((record) => [record.slug, record.status]));
    return NextResponse.json({
      success: true,
      events: SYMPOSIUM_EVENTS.filter((item) => bySlug.get(item.slug) !== "archived").map((item) => ({
        slug: item.slug,
        name: item.name,
        category: item.category,
        minTeam: item.minTeam,
        maxTeam: item.maxTeam,
        teamSize: item.teamSize,
      })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ success: false, message: "You do not have permission to create registrations." }, { status: 403 });
    }
    console.error("Manual registration event list error:", error);
    return NextResponse.json({ success: false, message: "Unable to load events." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  await connection();
  let claimedParticipantIds: string[] = [];
  let claimedEventSlug = "";
  let darkQuestQuotaReserved = false;
  let reservedCollegeKey = "";

  try {
    const admin = await requirePermission("registrations:manage");
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({
        success: false,
        message: "Check the event, institution and participant details.",
        errors: parsed.error.flatten().fieldErrors,
      }, { status: 400 });
    }

    await ensureEventRegistrationSettings();
    const event = SYMPOSIUM_EVENTS.find((item) => item.slug === parsed.data.eventSlug);
    if (!event) {
      return NextResponse.json({ success: false, message: "Event not found." }, { status: 404 });
    }
    claimedEventSlug = event.slug;
    const eventRecord = await Event.findOne({ slug: event.slug }).select("status").lean();
    if (eventRecord?.status === "archived") {
      return NextResponse.json({ success: false, message: "This event is archived and cannot accept registrations." }, { status: 409 });
    }
    if (parsed.data.members.length < event.minTeam || parsed.data.members.length > event.maxTeam) {
      return NextResponse.json({
        success: false,
        message: event.minTeam === event.maxTeam
          ? event.name + " requires exactly " + event.minTeam + " participant(s)."
          : event.name + " requires " + event.minTeam + "–" + event.maxTeam + " participant(s).",
      }, { status: 400 });
    }

    const collegeKey = normalizeKey(parsed.data.college);
    const departmentKey = normalizeKey(parsed.data.department);
    const members = parsed.data.members.map((member) => ({
      name: member.name.trim(),
      mobile: normalizeIndianMobile(member.mobile),
      email: normalizeRegistrationEmail(member.email),
      registerNumber: normalizeRegisterNumber(member.registerNumber),
    }));

    const emails = members.map((member) => member.email);
    if (new Set(emails).size !== emails.length) {
      return NextResponse.json({ success: false, message: "Each participant must have a different email address." }, { status: 400 });
    }
    const registerNumbers = members.map((member) => member.registerNumber);
    if (new Set(registerNumbers).size !== registerNumbers.length) {
      return NextResponse.json({ success: false, message: "Each participant must have a different register number." }, { status: 400 });
    }

    const results = await Promise.all(members.map((member) => createOrFindParticipant({
      ...member,
      college: parsed.data.college,
      city: parsed.data.city,
      department: parsed.data.department,
      allowInstitutionMismatch: true,
    })));
    const failedIndex = results.findIndex((result) => "error" in result);
    if (failedIndex >= 0) {
      const failed = results[failedIndex];
      if (failed && "error" in failed) {
        return NextResponse.json({
          success: false,
          message: "Participant " + (failedIndex + 1) + " (" + members[failedIndex].name + "): " + failed.error,
        }, { status: 409 });
      }
    }

    const participants = results.map((result) => {
      if ("error" in result) throw new Error("Unable to resolve participant profile.");
      return result.participant;
    });
    const participantIds = participants.map((participant) => participant._id);

    const alreadyRegistered = await EventRegistration.findOne({
      eventSlug: event.slug,
      status: "confirmed",
      "members.participantId": { $in: participantIds },
    }).select("members.participantId members.name").lean();
    if (alreadyRegistered) {
      const duplicate = alreadyRegistered.members.find((member: { participantId: { toString(): string }; name: string }) =>
        participantIds.some((id) => id.toString() === member.participantId.toString()),
      );
      return NextResponse.json({
        success: false,
        message: (duplicate?.name ?? "A participant") + " is already registered for " + event.name + ".",
      }, { status: 409 });
    }

    const histories = await EventRegistration.aggregate([
      { $match: { status: "confirmed", "members.participantId": { $in: participantIds } } },
      { $unwind: "$members" },
      { $match: { "members.participantId": { $in: participantIds } } },
      { $group: { _id: "$members.participantId", events: { $addToSet: "$eventSlug" } } },
    ]);
    const historyById = new Map<string, string[]>(
      histories.map((row: { _id: { toString(): string }; events: string[] }) => [row._id.toString(), row.events]),
    );
    for (let index = 0; index < participants.length; index += 1) {
      const history = historyById.get(participants[index]._id.toString()) ?? [];
      if (history.length >= 2) {
        return NextResponse.json({
          success: false,
          message: members[index].name + " has already reached the two-event participation limit.",
        }, { status: 409 });
      }
    }

    for (const participant of participants) {
      const updated = await Participant.findOneAndUpdate(
        {
          _id: participant._id,
          eventSlugs: { $ne: event.slug },
          $expr: { $lt: [{ $size: { $ifNull: ["$eventSlugs", []] } }, 2] },
        },
        { $addToSet: { eventSlugs: event.slug } },
        { returnDocument: "after" },
      );
      if (!updated) {
        const current = await Participant.findById(participant._id).select("eventSlugs").lean();
        const reason = current?.eventSlugs?.includes(event.slug)
          ? " is already registered for " + event.name + "."
          : " has already reached the two-event participation limit.";
        throw new Error(participant.name + reason);
      }
      claimedParticipantIds.push(participant._id.toString());
    }

    if (event.slug === "dark-quest-blindfold-clues") {
      reservedCollegeKey = collegeKey;
      const existing = await EventCollegeQuota.findOneAndUpdate(
        { eventSlug: event.slug, collegeKey, teamCount: { $lt: 2 } },
        { $inc: { teamCount: 1 } },
        { returnDocument: "after" },
      );
      if (existing) {
        darkQuestQuotaReserved = true;
      } else {
        try {
          await EventCollegeQuota.create({ eventSlug: event.slug, collegeKey, teamCount: 1 });
          darkQuestQuotaReserved = true;
        } catch (error) {
          if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
          const retry = await EventCollegeQuota.findOneAndUpdate(
            { eventSlug: event.slug, collegeKey, teamCount: { $lt: 2 } },
            { $inc: { teamCount: 1 } },
            { returnDocument: "after" },
          );
          if (!retry) throw new Error("Your college already has the maximum of two Dark Quest teams.");
          darkQuestQuotaReserved = true;
        }
      }
    } else {
      const departmentQuotaKey = event.slug + "|" + collegeKey + "|" + departmentKey;
      const existingTeam = await EventRegistration.findOne({
        departmentQuotaKey,
        status: "confirmed",
      }).select("_id").lean();
      if (existingTeam) {
        throw new Error("Your college and department already have a team registered for " + event.name + ".");
      }
    }

    const registration = await EventRegistration.create({
      registrationReference: createRegistrationReference(),
      eventSlug: event.slug,
      eventName: event.name,
      contactParticipantId: participants[0]._id,
      college: parsed.data.college.trim(),
      collegeKey,
      city: parsed.data.city.trim(),
      department: parsed.data.department.trim(),
      departmentKey,
      ...(event.slug === "dark-quest-blindfold-clues"
        ? {}
        : { departmentQuotaKey: event.slug + "|" + collegeKey + "|" + departmentKey }),
      members: participants.map((participant) => ({
        participantId: participant._id,
        name: participant.name,
        mobile: participant.mobile,
        email: participant.email,
        registerNumber: participant.registerNumber,
      })),
      teamSize: participants.length,
      status: "confirmed",
      registrationSource: parsed.data.source,
      createdByAdminId: String(admin._id ?? admin.id ?? ""),
      registrationNote: parsed.data.note,
    });

    claimedParticipantIds = [];
    darkQuestQuotaReserved = false;
    return NextResponse.json({
      success: true,
      message: parsed.data.source === "onsite" ? "On-spot registration completed." : "Manual registration completed.",
      registration: {
        id: registration._id.toString(),
        reference: registration.registrationReference,
        eventName: event.name,
        teamSize: participants.length,
        source: parsed.data.source,
        members: participants.map((participant) => participant.name),
      },
    }, { status: 201 });
  } catch (error) {
    if (claimedParticipantIds.length) {
      await Participant.updateMany(
        { _id: { $in: claimedParticipantIds } },
        { $pull: { eventSlugs: claimedEventSlug } },
      ).catch(() => undefined);
    }
    if (darkQuestQuotaReserved && reservedCollegeKey) {
      await EventCollegeQuota.updateOne(
        { eventSlug: "dark-quest-blindfold-clues", collegeKey: reservedCollegeKey, teamCount: { $gt: 0 } },
        { $inc: { teamCount: -1 } },
      ).catch(() => undefined);
    }
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ success: false, message: "You do not have permission to create registrations." }, { status: 403 });
    }
    if (error instanceof Error && /mobile number|email address|register number|already registered|participation limit|already have a team|maximum of two Dark Quest teams/.test(error.message)) {
      return NextResponse.json({ success: false, message: error.message }, { status: 409 });
    }
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return NextResponse.json({ success: false, message: "This participant or team is already registered for the selected event." }, { status: 409 });
    }
    console.error("Admin manual registration error:", error);
    return NextResponse.json({ success: false, message: "Unable to create this registration." }, { status: 500 });
  }
}
