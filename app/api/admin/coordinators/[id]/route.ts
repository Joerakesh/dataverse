import { connection, NextResponse } from "next/server";
import { z } from "zod";
import mongoose from "mongoose";
import Admin from "@/models/Admin";
import Event from "@/models/Event";
import { hashPassword } from "@/src/lib/password";
import { requirePermission } from "@/src/lib/authorization";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128).optional().or(z.literal("")),
  eventIds: z.array(z.string().regex(/^[a-f\\d]{24}$/i)).min(1).max(100),
});

function handleAuthError(error: unknown) {
  if (error instanceof Error && error.message === "UNAUTHORIZED") return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
  if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ success: false, message: "You do not have permission to manage coordinators." }, { status: 403 });
  return null;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  try {
    await requirePermission("coordinators:manage");
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ success: false, message: "Invalid coordinator ID." }, { status: 400 });
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ success: false, message: "Enter a valid name, email, at least one event, and an optional password of at least 8 characters.", errors: parsed.error.flatten().fieldErrors }, { status: 400 });

    const coordinator = await Admin.findOne({ _id: id, role: "event_manager" });
    if (!coordinator) return NextResponse.json({ success: false, message: "Coordinator not found." }, { status: 404 });

    const eventIds = [...new Set(parsed.data.eventIds)];
    const events = await Event.find({ _id: { $in: eventIds }, status: { $ne: "archived" } }).select("_id").lean();
    if (events.length !== eventIds.length) return NextResponse.json({ success: false, message: "One or more selected events are invalid or archived." }, { status: 400 });

    const duplicate = await Admin.findOne({ email: parsed.data.email, _id: { $ne: id } }).select("_id").lean();
    if (duplicate) return NextResponse.json({ success: false, message: "Another admin account already uses this email address." }, { status: 409 });

    coordinator.name = parsed.data.name;
    coordinator.email = parsed.data.email;
    coordinator.assignedEventIds = eventIds.map((eventId) => new mongoose.Types.ObjectId(eventId)) as typeof coordinator.assignedEventIds;
    if (parsed.data.password) coordinator.passwordHash = await hashPassword(parsed.data.password);
    await coordinator.save();

    return NextResponse.json({ success: true, message: "Coordinator details updated successfully." });
  } catch (error) {
    const authError = handleAuthError(error);
    if (authError) return authError;
    if (error && typeof error === "object" && "code" in error && error.code === 11000) return NextResponse.json({ success: false, message: "Another admin account already uses this email address." }, { status: 409 });
    console.error("Update coordinator error:", error);
    return NextResponse.json({ success: false, message: "Unable to update coordinator." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  try {
    await requirePermission("coordinators:manage");
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ success: false, message: "Invalid coordinator ID." }, { status: 400 });
    const deleted = await Admin.findOneAndDelete({ _id: id, role: "event_manager" }).select("_id").lean();
    if (!deleted) return NextResponse.json({ success: false, message: "Coordinator not found." }, { status: 404 });
    return NextResponse.json({ success: true, message: "Coordinator account deleted." });
  } catch (error) {
    const authError = handleAuthError(error);
    if (authError) return authError;
    console.error("Delete coordinator error:", error);
    return NextResponse.json({ success: false, message: "Unable to delete coordinator." }, { status: 500 });
  }
}
