import { connection, NextResponse } from "next/server";
import { z } from "zod";
import EventRegistration from "@/models/EventRegistration";
import Event from "@/models/Event";
import { requirePermission } from "@/src/lib/authorization";
import { sendAnnouncementEmail } from "@/src/lib/announcement-email";

const schema = z.object({
  subject: z.string().trim().min(3).max(180),
  message: z.string().trim().min(10).max(10000),
  eventSlug: z.string().trim().max(80).optional().default(""),
});

export async function POST(request: Request) {
  await connection();
  try {
    const admin = await requirePermission("registrations:manage");
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ success: false, message: "Enter a subject and announcement message." }, { status: 400 });
    const { subject, message, eventSlug } = parsed.data;

    const filter: Record<string, unknown> = { status: "confirmed" };
    if (admin.role === "event_manager") {
      const assigned = await Event.find({ _id: { $in: admin.assignedEventIds ?? [] }, status: { $ne: "archived" } }).select("slug").lean();
      const slugs = assigned.map((item) => item.slug);
      if (eventSlug && !slugs.includes(eventSlug)) return NextResponse.json({ success: false, message: "You are not assigned to this event." }, { status: 403 });
      filter.eventSlug = eventSlug ? eventSlug : { $in: slugs };
    } else if (eventSlug) {
      filter.eventSlug = eventSlug;
    }

    const registrations = await EventRegistration.find(filter).select("members.email").lean();
    const recipientEmails = (registrations as Array<{
      members?: Array<{ email?: string | null }> | null;
    }>).flatMap((registration) =>
      (registration.members ?? [])
        .map((member) => member.email?.trim().toLowerCase())
        .filter((email): email is string =>
          Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)),
        ),
    );
    const recipients = [...new Set(recipientEmails)];
    if (!recipients.length) return NextResponse.json({ success: true, sent: 0, failed: 0, total: 0, message: "No confirmed participant email addresses were found." });

    let sent = 0;
    let failed = 0;
    for (const email of recipients) {
      try {
        await sendAnnouncementEmail(email, subject, message);
        sent++;
      } catch {
        failed++;
      }
    }
    return NextResponse.json({ success: true, sent, failed, total: recipients.length, message: `Announcement processed: ${sent} sent, ${failed} failed.` });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ success: false, message: "You do not have permission to send participant announcements." }, { status: 403 });
    console.error("Admin announcement email error:", error);
    return NextResponse.json({ success: false, message: "Unable to send announcement emails." }, { status: 500 });
  }
}
