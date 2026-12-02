import { connection, NextResponse } from "next/server";
import Event from "@/models/Event";
import EventRegistration from "@/models/EventRegistration";
import { requirePermission } from "@/src/lib/authorization";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await connection();
  try {
    const admin = await requirePermission("mailer:send");
    const url = new URL(request.url);
    const requestedSlug = (url.searchParams.get("event") ?? "").trim();
    const eventFilter: Record<string, unknown> = { status: { $ne: "archived" } };
    if (admin.role === "event_manager") eventFilter._id = { $in: admin.assignedEventIds ?? [] };

    const events = await Event.find(eventFilter)
      .select("name slug category date venue startTime endTime rules")
      .sort({ displayOrder: 1, name: 1 })
      .lean();

    if (!requestedSlug) {
      return NextResponse.json({
        success: true,
        events: events.map((event) => ({
          id: event._id.toString(), name: event.name, slug: event.slug, category: event.category,
          date: event.date?.toISOString() ?? "", venue: event.venue ?? "",
          startTime: event.startTime ?? "", endTime: event.endTime ?? "", rules: event.rules ?? [],
        })),
        recipients: [],
      });
    }

    const selectedEvent = events.find((event) => event.slug === requestedSlug);
    if (!selectedEvent) return NextResponse.json({ success: false, message: "Event not found or not assigned to your account." }, { status: 404 });

    const registrations = await EventRegistration.find({ eventSlug: requestedSlug, status: "confirmed" })
      .select("members.name members.email")
      .lean();
    const unique = new Map<string, { email: string; name: string }>();
    for (const registration of registrations) {
      for (const member of registration.members ?? []) {
        const email = String(member.email ?? "").trim().toLowerCase();
        if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !unique.has(email)) {
          unique.set(email, { email, name: member.name ?? "" });
        }
      }
    }

    return NextResponse.json({
      success: true,
      events: events.map((event) => ({
        id: event._id.toString(), name: event.name, slug: event.slug, category: event.category,
        date: event.date?.toISOString() ?? "", venue: event.venue ?? "",
        startTime: event.startTime ?? "", endTime: event.endTime ?? "", rules: event.rules ?? [],
      })),
      event: {
        id: selectedEvent._id.toString(), name: selectedEvent.name, slug: selectedEvent.slug,
        category: selectedEvent.category, date: selectedEvent.date?.toISOString() ?? "",
        venue: selectedEvent.venue ?? "", startTime: selectedEvent.startTime ?? "",
        endTime: selectedEvent.endTime ?? "", rules: selectedEvent.rules ?? [],
      },
      recipients: [...unique.values()],
      registrationCount: registrations.length,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ success: false, message: "Your account does not have permission to send event emails." }, { status: 403 });
    console.error("Event mailer recipients error:", error);
    return NextResponse.json({ success: false, message: "Unable to load event recipients." }, { status: 500 });
  }
}
