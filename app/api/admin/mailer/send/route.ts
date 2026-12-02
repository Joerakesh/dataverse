import { connection, NextResponse } from "next/server";
import Event from "@/models/Event";
import EventRegistration from "@/models/EventRegistration";
import EmailCampaign from "@/models/EmailCampaign";
import { requirePermission } from "@/src/lib/authorization";
import { normalizeRegistrationEmail, sendAdminHtmlEmail, type AdminEmailAttachment } from "@/src/lib/registration-email";

export const maxDuration = 60;

const MAX_RECIPIENTS = 100;
const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

function formatEventDate(value?: Date | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(value);
}

function plainText(html: string) {
  return html.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}

function interpolate(template: string, values: Record<string, string>) {
  return template.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (_match, key: string) => values[key] ?? "");
}

export async function POST(request: Request) {
  await connection();
  try {
    const admin = await requirePermission("mailer:send");
    const form = await request.formData();
    const eventSlug = String(form.get("eventSlug") ?? "").trim();
    const subject = String(form.get("subject") ?? "").replace(/[\r\n]/g, " ").trim();
    const html = String(form.get("html") ?? "").trim();
    const manualText = String(form.get("manualEmails") ?? "");
    if ((!process.env.AWS_REGION && !process.env.AWS_DEFAULT_REGION) || !process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY || !process.env.SES_FROM_EMAIL) {
      return NextResponse.json({ success: false, message: "Amazon SES is not configured. Check the existing AWS SES environment variables in Vercel." }, { status: 503 });
    }
    if (!subject || subject.length > 200) return NextResponse.json({ success: false, message: "Enter an email subject (maximum 200 characters)." }, { status: 400 });
    if (!html || html.length > 120_000) return NextResponse.json({ success: false, message: "Enter HTML email content (maximum 120 KB)." }, { status: 400 });

    const attachments: AdminEmailAttachment[] = [];
    const files = form.getAll("attachments").filter((value): value is File => value instanceof File && value.size > 0);
    if (files.length > MAX_ATTACHMENTS) return NextResponse.json({ success: false, message: "Attach no more than 5 files." }, { status: 400 });
    let totalBytes = 0;
    for (const file of files) {
      totalBytes += file.size;
      if (totalBytes > MAX_ATTACHMENT_BYTES) return NextResponse.json({ success: false, message: "Total attachment size must be 4 MB or less." }, { status: 400 });
      const filename = file.name.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 120) || "attachment";
      const contentType = file.type || "application/octet-stream";
      attachments.push({ filename, contentType, content: Buffer.from(await file.arrayBuffer()) });
    }

    const recipients = new Map<string, string>();
    let eventName = "Manual recipients";
    let event: Awaited<ReturnType<typeof Event.findOne>> | null = null;
    if (eventSlug) {
      const filter: Record<string, unknown> = { slug: eventSlug, status: { $ne: "archived" } };
      if (admin.role === "event_manager") filter._id = { $in: admin.assignedEventIds ?? [] };
      event = await Event.findOne(filter).select("name date venue startTime endTime rules").lean();
      if (!event) return NextResponse.json({ success: false, message: "Selected event was not found or is not assigned to your account." }, { status: 404 });
      eventName = event.name;
      const registrations = await EventRegistration.find({ eventSlug, status: "confirmed" }).select("members.name members.email").lean();
      for (const registration of registrations) {
        for (const member of registration.members ?? []) {
          const email = String(member.email ?? "").trim().toLowerCase();
          if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !recipients.has(email)) recipients.set(email, member.name ?? "");
        }
      }
    }

    const manualEmails = manualText.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean);
    for (const value of manualEmails) {
      try {
        const email = normalizeRegistrationEmail(value);
        if (!recipients.has(email)) recipients.set(email, "");
      } catch {
        return NextResponse.json({ success: false, message: "Invalid email address: " + value.slice(0, 100) }, { status: 400 });
      }
    }
    if (recipients.size === 0) return NextResponse.json({ success: false, message: "Select an event or enter at least one email address." }, { status: 400 });
    if (recipients.size > MAX_RECIPIENTS) return NextResponse.json({ success: false, message: "A campaign can contain up to " + MAX_RECIPIENTS + " unique recipients. Split larger event lists into separate campaigns." }, { status: 400 });

    const eventValues = {
      eventName: escapeHtml(event?.name ?? ""),
      eventDate: escapeHtml(formatEventDate(event?.date ?? null)),
      venue: escapeHtml(event?.venue ?? ""),
      startTime: escapeHtml(event?.startTime ?? ""),
      endTime: escapeHtml(event?.endTime ?? ""),
      eventTime: escapeHtml([event?.startTime, event?.endTime].filter(Boolean).join(" – ")),
      rules: (event?.rules ?? []).map((rule: string) => "<li>" + escapeHtml(rule) + "</li>").join(""),
    };

    const campaign = await EmailCampaign.create({
      eventSlug, eventName, subject, status: "sending", totalRecipients: recipients.size,
      sentCount: 0, failedCount: 0, recipients: [],
      attachments: attachments.map((item) => ({ filename: item.filename, contentType: item.contentType, size: item.content.length })),
      createdBy: admin.email ?? admin.name ?? "",
    });

    const entries = [...recipients.entries()];
    for (let offset = 0; offset < entries.length; offset += 5) {
      const batch = entries.slice(offset, offset + 5);
      const results = await Promise.all(batch.map(async ([email, participantName]) => {
        const values = {
          ...eventValues,
          participantName: escapeHtml(participantName || "Participant"),
          participantEmail: escapeHtml(email),
        };
        const personalizedHtml = interpolate(html, values);
        const personalizedSubject = interpolate(subject, values);
        try {
          const result = await sendAdminHtmlEmail({
            recipient: email,
            subject: personalizedSubject,
            html: personalizedHtml,
            text: plainText(personalizedHtml),
            attachments,
          });
          return { email, participantName, status: "sent" as const, messageId: result.messageId, error: "" };
        } catch (error) {
          const code = error instanceof Error ? error.message : "EMAIL_DELIVERY_FAILED";
          return { email, participantName, status: "failed" as const, messageId: "", error: code };
        }
      }));
      campaign.recipients.push(...results);
      campaign.sentCount += results.filter((item) => item.status === "sent").length;
      campaign.failedCount += results.filter((item) => item.status === "failed").length;
      await campaign.save();
    }

    campaign.status = campaign.sentCount === campaign.totalRecipients ? "completed"
      : campaign.sentCount === 0 ? "failed" : "partial";
    campaign.completedAt = new Date();
    await campaign.save();

    return NextResponse.json({
      success: true,
      message: "Email campaign completed.",
      campaign: {
        id: campaign._id.toString(), eventName, totalRecipients: campaign.totalRecipients,
        sentCount: campaign.sentCount, failedCount: campaign.failedCount,
        status: campaign.status,
        failedRecipients: campaign.recipients.filter((item: { status: string; email: string; error: string }) => item.status === "failed").map((item: { email: string; error: string }) => ({ email: item.email, error: item.error })),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ success: false, message: "Your account does not have permission to send emails." }, { status: 403 });
    if (error instanceof Error && error.message === "SES_EMAIL_PROVIDER_NOT_CONFIGURED") return NextResponse.json({ success: false, message: "Amazon SES is not configured. Check the existing AWS SES environment variables in Vercel." }, { status: 503 });
    console.error("Admin email campaign send error:", error);
    return NextResponse.json({ success: false, message: "Unable to send this email campaign. Check the campaign history and Vercel logs." }, { status: 500 });
  }
}
