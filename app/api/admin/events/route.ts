import { connection, NextResponse } from "next/server";
import { ensureEventRegistrationSettings, getEventRegistrationSettings } from "@/src/lib/event-registration-settings";
import { z } from "zod";
import Event from "@/models/Event";
import { requirePermission } from "@/src/lib/authorization";

const schema = z.object({
  name: z.string().trim().min(2).max(120), slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  category: z.string().trim().min(2).max(80), description: z.string().trim().min(1).max(10000),
  shortDescription: z.string().trim().max(300).optional(), rules: z.array(z.string().trim().max(2000)).max(100).optional(),
  teamSize: z.object({ min: z.number().int().min(1).max(100), max: z.number().int().min(1).max(100) }).optional(),
  venue: z.string().trim().max(200).optional(), date: z.coerce.date().optional(), startTime: z.string().max(20).optional(), endTime: z.string().max(20).optional(),
  coordinators: z.array(z.object({ name: z.string().trim().min(1).max(120) })).max(20).optional(),
  registrationOpen: z.boolean().optional(), maxParticipants: z.number().int().positive().optional(), status: z.enum(["draft", "published", "archived"]).optional(),
  image: z.string().url().optional(), displayOrder: z.number().int().optional(),
}).refine((data) => !data.teamSize || data.teamSize.min <= data.teamSize.max, { message: "Minimum team size must not exceed maximum." });

export async function GET() {
  await connection();
  try {
    await requirePermission("events:manage");
    const events = await getEventRegistrationSettings();
    return NextResponse.json({ success: true, events });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ success: false, message: "You do not have permission to manage events." }, { status: 403 });
    }
    console.error("Admin events list error:", error);
    return NextResponse.json({ success: false, message: "Unable to load events." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await requirePermission("events:manage");
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid event data.", errors: parsed.error.flatten().fieldErrors }, { status: 400 });
    const event = await Event.create(parsed.data);
    return NextResponse.json({ success: true, event }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ success: false, message: "Permission denied." }, { status: 403 });
    if (error && typeof error === "object" && "code" in error && error.code === 11000) return NextResponse.json({ success: false, message: "An event with this slug already exists." }, { status: 409 });
    console.error("Create event error:", error);
    return NextResponse.json({ success: false, message: "Unable to create event." }, { status: 500 });
  }
}
