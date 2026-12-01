import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/src/lib/authorization";
import { sendAnnouncementEmail } from "@/src/lib/announcement-email";

const schema = z.object({
  email: z.string().trim().email().max(254),
});

const TEST_EMAIL_SUBJECT = "DATAVERSE 2K26 — Participant Event Guide";

const TEST_EMAIL_MESSAGE = `Hello Participant,

Here is the current participant information for DATAVERSE 2K26. Please review it before arriving.

EVENT DETAILS
• Event date: Friday, 4 December 2026
• Venue: Loyola College, Centenary Building, Chennai – 600034
• Reporting: 9:00 AM onwards at the registration desk
• Event-wise session times: The detailed slots will be communicated by the organisers. Report to your event venue on time; late arrival may result in disqualification.
• Closing and prize distribution: During the Valedictory Function; exact timing will be announced.

ON ARRIVAL
1. Report to the registration desk first.
2. Carry your valid College ID Card and Bonafide Certificate.
3. Collect your participation card before attending your event.
4. Follow event signage and coordinator instructions for your exact room or floor. Individual room allocations will be shared by the organisers.

WHAT TO BRING
• Valid College ID Card
• Bonafide Certificate
• Laptop and any event-required files, software or presentation materials, if required for your registered event. Check your event rules for specific requirements.
• Any personal essentials you need for the day

FOOD AND PERSONAL BELONGINGS
Participants must arrange their own food and refreshments and are responsible for their personal belongings.

IMPORTANT DO’S
• Arrive on time and follow the instructions of organisers and coordinators.
• Follow your event’s published team-size, round, submission and equipment requirements.
• Maintain discipline and follow the institution’s dress code.
• Read the event-specific rules before participating.

DON’TS
• Do not engage in misconduct, malpractice or damage to college property; these may result in disqualification.
• Do not use mobile phones or smart devices during Intelliquest rounds; they are prohibited throughout that event.
• Do not assume a specific room or event slot until it is confirmed by the organisers.

The decisions of the judges and organising committee are final. Event guidelines may be updated by the organisers; please check the official DATAVERSE 2K26 website and announcements for updates and event-specific rules.

We look forward to welcoming you to DATAVERSE 2K26!

DATAVERSE 2K26 Organising Team
Loyola College`;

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
      TEST_EMAIL_SUBJECT,
      TEST_EMAIL_MESSAGE,
    );
    return NextResponse.json({ success: true, message: "Participant event guide sent to " + parsed.data.email + "." });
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
