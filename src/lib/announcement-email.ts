import { createHash, createHmac } from "crypto";

function hmac(key: Buffer | string, value: string) {
  return createHmac("sha256", key).update(value, "utf8").digest();
}
function signingKey(secret: string, date: string, region: string) {
  return hmac(hmac(hmac(hmac("AWS4" + secret, date), region), "ses"), "aws4_request");
}
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

export async function sendAnnouncementEmail(recipient: string, subject: string, message: string) {
  const region = (process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION)?.trim();
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const sessionToken = process.env.AWS_SESSION_TOKEN?.trim();
  const fromEmail = process.env.SES_FROM_EMAIL?.trim();
  if (!region || !accessKeyId || !secretAccessKey || !fromEmail) throw new Error("SES_EMAIL_PROVIDER_NOT_CONFIGURED");

  const safeSubject = subject.trim().slice(0, 180);
  const safeMessage = message.trim().slice(0, 10000);
  const paragraphs = safeMessage.split(/\r?\n/).map((line) => "<p style=\"margin:0 0 12px;line-height:1.65;\">" + escapeHtml(line) + "</p>").join("");
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:28px 12px;background:#050b0a;font-family:Arial,sans-serif;color:#e5eee9"><main style="max-width:600px;margin:auto;padding:28px;background:#091411;border:1px solid #14513b;border-radius:16px"><p style="color:#6ee7b7;font-size:12px;letter-spacing:3px;font-weight:bold">DATAVERSE 2K26</p><h1 style="font-size:22px;color:#f0fdf4">${escapeHtml(safeSubject)}</h1><section style="font-size:14px;color:#c5d4cb">${paragraphs}</section><hr style="border:0;border-top:1px solid #163d2d;margin:24px 0"><p style="font-size:11px;color:#91a79a">DATAVERSE 2K26 · Loyola College<br>This is an event announcement from the organising team.</p></main></body></html>`;
  const body = JSON.stringify({
    FromEmailAddress: fromEmail,
    Destination: { ToAddresses: [recipient.trim().toLowerCase()] },
    Content: { Simple: {
      Subject: { Data: safeSubject, Charset: "UTF-8" },
      Body: { Html: { Data: html, Charset: "UTF-8" }, Text: { Data: safeMessage, Charset: "UTF-8" } },
    } },
    ...(process.env.SES_REPLY_TO_EMAIL ? { ReplyToAddresses: [process.env.SES_REPLY_TO_EMAIL] } : {}),
    ...(process.env.SES_CONFIGURATION_SET ? { ConfigurationSetName: process.env.SES_CONFIGURATION_SET } : {}),
  });
  const bodyHash = createHash("sha256").update(body, "utf8").digest("hex");
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const host = "email." + region + ".amazonaws.com";
  const headers: Record<string, string> = { "content-type": "application/json", host, "x-amz-content-sha256": bodyHash, "x-amz-date": amzDate };
  if (sessionToken) headers["x-amz-security-token"] = sessionToken;
  const sorted = Object.entries(headers).sort(([a], [b]) => a.localeCompare(b));
  const canonicalHeaders = sorted.map(([k, v]) => k.toLowerCase() + ":" + v.trim().replace(/\s+/g, " ") + "\n").join("");
  const signedHeaders = sorted.map(([k]) => k.toLowerCase()).join(";");
  const canonicalRequest = ["POST", "/v2/email/outbound-emails", "", canonicalHeaders, signedHeaders, bodyHash].join("\n");
  const scope = dateStamp + "/" + region + "/ses/aws4_request";
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(canonicalRequest, "utf8").digest("hex")].join("\n");
  const signature = createHmac("sha256", signingKey(secretAccessKey, dateStamp, region)).update(stringToSign, "utf8").digest("hex");
  headers.Authorization = "AWS4-HMAC-SHA256 Credential=" + accessKeyId + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature;
  const response = await fetch("https://" + host + "/v2/email/outbound-emails", { method: "POST", headers, body, cache: "no-store" });
  if (!response.ok) {
    console.error("SES announcement send failed:", response.status, (await response.text()).slice(0, 300));
    throw new Error("SES_EMAIL_PROVIDER_FAILED");
  }
}
