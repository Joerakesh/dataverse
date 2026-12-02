import { connection, NextResponse } from "next/server";
import EmailCampaign from "@/models/EmailCampaign";
import { requirePermission } from "@/src/lib/authorization";

export const dynamic = "force-dynamic";

export async function GET() {
  await connection();
  try {
    await requirePermission("mailer:send");
    const campaigns = await EmailCampaign.find({})
      .select("eventName eventSlug subject status totalRecipients sentCount failedCount attachments createdBy createdAt completedAt")
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    return NextResponse.json({
      success: true,
      campaigns: campaigns.map((item) => ({
        id: item._id.toString(), eventName: item.eventName, eventSlug: item.eventSlug,
        subject: item.subject, status: item.status, totalRecipients: item.totalRecipients,
        sentCount: item.sentCount, failedCount: item.failedCount,
        attachments: item.attachments ?? [], createdBy: item.createdBy,
        createdAt: item.createdAt, completedAt: item.completedAt,
      })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ success: false, message: "Permission denied." }, { status: 403 });
    console.error("Email campaign history error:", error);
    return NextResponse.json({ success: false, message: "Unable to load email history." }, { status: 500 });
  }
}
