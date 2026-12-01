import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/src/lib/authorization";
import { sendAnnouncementEmail } from "@/src/lib/announcement-email";

const schema = z.object({
  email: z.string().trim().email().max(254),
});

export async function POST(request: Request) {
  await connection();
  try {
    await requirePermission("registrations:manage");
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ success: false, message: "Enter a valid test recipient email address." }, { status: 400 });
    }

    await sendAnnouncementEmail(
      parsed.data.email,
      "DATAVERSE 2K26 — Test Email",
      "This is a test email from the DATAVERSE 2K26 admin console. Your Amazon SES email configuration is working.",
    );
    return NextResponse.json({ success: true, message: "Test email sent to " + parsed.data.email + "." });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ success: false, message: "You do not have permission to send test emails." }, { status: 403 });
    }
    console.error("Admin test email error:", error);
    return NextResponse.json({ success: false, message: "Unable to send test email. Check the SES sender configuration and recipient verification status." }, { status: 500 });
  }
}
