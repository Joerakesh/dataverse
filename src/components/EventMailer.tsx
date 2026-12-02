"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, ChevronDown, Clock3, Eye, FileText, History, LoaderCircle, Mail, Paperclip, RefreshCw, Send, Trash2, Users, X } from "lucide-react";

type AdminInfo = { name: string; email: string; role: string; permissions: string[] };
type EventInfo = {
  id: string; name: string; slug: string; category: string; date: string;
  venue: string; startTime: string; endTime: string; rules: string[];
};
type Recipient = { email: string; name: string };
type Campaign = {
  id: string; eventName: string; subject: string; status: string;
  totalRecipients: number; sentCount: number; failedCount: number;
  attachments: { filename: string; size: number }[]; createdAt: string;
};
type CampaignResult = {
  id: string; eventName: string; totalRecipients: number; sentCount: number;
  failedCount: number; status: string; failedRecipients: { email: string; error: string }[];
};

const DEFAULT_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:28px 12px;background:#f3f6f4;font-family:Arial,Helvetica,sans-serif;color:#17251e">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:auto;background:#fff;border-radius:14px;overflow:hidden">
    <tr><td style="padding:26px 30px;background:#063b2b;color:#fff">
      <div style="font-size:12px;letter-spacing:3px;font-weight:bold">DATAVERSE 2K26</div>
      <h1 style="font-size:24px;margin:14px 0 0">Participation Approved</h1>
    </td></tr>
    <tr><td style="padding:30px">
      <p>Hello {{participantName}},</p>
      <p>Your participation in <strong>{{eventName}}</strong> has been approved. Please review the updated event details below.</p>
      <div style="padding:18px;background:#f1f7f3;border-radius:10px;line-height:1.8">
        <strong>Date:</strong> {{eventDate}}<br>
        <strong>Venue:</strong> {{venue}}<br>
        <strong>Time:</strong> {{eventTime}}
      </div>
      <h3 style="margin:24px 0 8px">Updated event rules</h3>
      <ul style="padding-left:20px;line-height:1.7">{{rules}}</ul>
      <p>Please report to the venue on time and follow the instructions of the event coordinators.</p>
      <p style="margin-top:28px">Regards,<br><strong>DATAVERSE 2K26 Organising Team</strong></p>
    </td></tr>
  </table>
</body></html>`;

function parseManualEmails(value: string) {
  return [...new Set(value.split(/[\\s,;]+/).map((item) => item.trim().toLowerCase()).filter((item) => /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(item)))];
}

function formatDate(value: string) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

function formatBytes(value: number) {
  return value < 1024 * 1024 ? Math.max(1, Math.round(value / 1024)) + " KB" : (value / (1024 * 1024)).toFixed(1) + " MB";
}

async function readJson(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) throw new Error("SESSION_EXPIRED");
  if (!response.ok || !data.success) throw new Error(data.message || "Request failed.");
  return data;
}

export default function EventMailer({ admin }: { admin: AdminInfo }) {
  const router = useRouter();
  const [events, setEvents] = useState<EventInfo[]>([]);
  const [selectedEvent, setSelectedEvent] = useState("");
  const [eventRecipients, setEventRecipients] = useState<Recipient[]>([]);
  const [eventInfo, setEventInfo] = useState<EventInfo | null>(null);
  const [manualEmails, setManualEmails] = useState("");
  const [subject, setSubject] = useState("DATAVERSE 2K26 – Participation Approved");
  const [html, setHtml] = useState(DEFAULT_HTML);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [result, setResult] = useState<CampaignResult | null>(null);
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadCampaigns = useCallback(async () => {
    const data = await readJson(await fetch("/api/admin/mailer/campaigns", { cache: "no-store", credentials: "include" }));
    setCampaigns(data.campaigns ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const [eventsData] = await Promise.all([
          readJson(await fetch("/api/admin/mailer/recipients", { cache: "no-store", credentials: "include" })),
          loadCampaigns(),
        ]);
        if (active) setEvents(eventsData.events ?? []);
      } catch (caught) {
        if (caught instanceof Error && caught.message === "SESSION_EXPIRED") router.replace("/admin/login");
        else if (active) setError(caught instanceof Error ? caught.message : "Unable to load the mailer.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [loadCampaigns, router]);

  useEffect(() => {
    if (!selectedEvent) {
      setEventRecipients([]);
      setEventInfo(null);
      return;
    }
    let active = true;
    setLoadingRecipients(true);
    setError("");
    fetch("/api/admin/mailer/recipients?event=" + encodeURIComponent(selectedEvent), { cache: "no-store", credentials: "include" })
      .then(readJson)
      .then((data) => {
        if (!active) return;
        setEventRecipients(data.recipients ?? []);
        setEventInfo(data.event ?? null);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "Unable to load event participants.");
      })
      .finally(() => { if (active) setLoadingRecipients(false); });
    return () => { active = false; };
  }, [selectedEvent]);

  const recipients = useMemo(() => {
    const unique = new Map<string, Recipient>();
    for (const item of eventRecipients) unique.set(item.email.toLowerCase(), item);
    for (const email of parseManualEmails(manualEmails)) if (!unique.has(email)) unique.set(email, { email, name: "" });
    return [...unique.values()];
  }, [eventRecipients, manualEmails]);

  const previewHtml = useMemo(() => {
    const rules = (eventInfo?.rules ?? []).map((rule) => "<li>" + rule.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char)) + "</li>").join("");
    const values: Record<string, string> = {
      eventName: eventInfo?.name ?? "Event name",
      eventDate: formatDate(eventInfo?.date ?? ""),
      venue: eventInfo?.venue ?? "Venue",
      startTime: eventInfo?.startTime ?? "",
      endTime: eventInfo?.endTime ?? "",
      eventTime: [eventInfo?.startTime, eventInfo?.endTime].filter(Boolean).join(" – ") || "Event time",
      participantName: recipients[0]?.name || "Participant",
      participantEmail: recipients[0]?.email || "participant@example.com",
      rules: rules || "<li>Updated event rules will appear here.</li>",
    };
    return html.replace(/\\{\\{\\s*([a-zA-Z]+)\\s*\\}\\}/g, (_match, key: string) => values[key] ?? "");
  }, [html, eventInfo, recipients]);

  const sendCampaign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setResult(null);
    if (recipients.length === 0) {
      setError("Select an event or enter at least one valid email address.");
      return;
    }
    if (!window.confirm("Send this email individually to " + recipients.length + " recipient(s)? This action cannot be undone.")) return;
    setSending(true);
    try {
      const body = new FormData();
      body.set("eventSlug", selectedEvent);
      body.set("manualEmails", manualEmails);
      body.set("subject", subject);
      body.set("html", html);
      attachments.forEach((file) => body.append("attachments", file, file.name));
      const data = await readJson(await fetch("/api/admin/mailer/send", {
        method: "POST", credentials: "include", body,
      }));
      setResult(data.campaign);
      setNotice("Campaign finished: " + data.campaign.sentCount + " sent, " + data.campaign.failedCount + " failed.");
      await loadCampaigns();
    } catch (caught) {
      if (caught instanceof Error && caught.message === "SESSION_EXPIRED") router.replace("/admin/login");
      else setError(caught instanceof Error ? caught.message : "Unable to send the campaign.");
    } finally {
      setSending(false);
    }
  };

  const addAttachments = (files: FileList | null) => {
    if (!files) return;
    const next = [...attachments, ...Array.from(files)];
    if (next.length > 5) {
      setError("You can attach up to 5 files.");
      return;
    }
    if (next.reduce((sum, file) => sum + file.size, 0) > 10 * 1024 * 1024) {
      setError("Total attachment size must be 10 MB or less.");
      return;
    }
    setError("");
    setAttachments(next);
  };

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(() => undefined);
    router.replace("/admin/login");
    router.refresh();
  };

  return (
    <main className="min-h-screen bg-[#05090c] text-slate-100">
      <header className="border-b border-emerald-500/20 bg-[#05090c]/95">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <div className="text-[10px] font-tech uppercase tracking-[.24em] text-emerald-400">DATAVERSE 2K26 · STAFF CONSOLE</div>
            <h1 className="mt-1 font-avengers text-3xl tracking-wider italic sm:text-4xl">EVENT MAILER</h1>
            <p className="mt-1 text-[10px] font-tech uppercase tracking-wider text-slate-500">{admin.name} · {admin.role.replaceAll("_", " ")}</p>
          </div>
          <div className="flex items-center gap-2">
            <a href="/admin" className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-tech font-bold uppercase text-slate-300 hover:border-emerald-500/40"><ArrowLeft size={14}/> Dashboard</a>
            <button type="button" onClick={() => void loadCampaigns()} className="rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-slate-300 hover:border-emerald-500/50" aria-label="Refresh history"><RefreshCw size={16}/></button>
            <button type="button" onClick={signOut} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-tech font-bold uppercase text-slate-300 hover:border-red-500/40">Sign out</button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 sm:py-7">
        {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-950/30 px-4 py-3 text-sm font-tech text-red-300">{error}</div>}
        {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-4 py-3 text-sm font-tech text-emerald-200"><CheckCircle2 size={16}/>{notice}</div>}
        {loading ? <div className="rounded-xl border border-slate-800 bg-[#091116] p-10 text-center text-sm font-tech text-slate-500"><LoaderCircle className="mr-2 inline animate-spin" size={18}/>Loading event mailer…</div> : (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,.8fr)]">
            <form onSubmit={sendCampaign} className="space-y-5">
              <section className="rounded-xl border border-slate-800 bg-[#091116] p-4 sm:p-5">
                <div className="mb-4 flex items-center gap-2 text-[10px] font-tech font-bold uppercase tracking-[.2em] text-emerald-400"><Users size={14}/> 01 · Recipients</div>
                <label className="mb-2 block text-xs font-tech text-slate-400">Select event (optional when using manual email IDs)</label>
                <div className="relative">
                  <select value={selectedEvent} onChange={(event) => setSelectedEvent(event.target.value)} className="w-full appearance-none rounded-lg border border-slate-700 bg-[#04090c] px-3 py-3 pr-10 text-sm font-tech text-slate-100 outline-none focus:border-emerald-500">
                    <option value="">Manual recipients only</option>
                    {events.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
                  </select>
                  <ChevronDown size={16} className="pointer-events-none absolute right-3 top-3.5 text-slate-500"/>
                </div>
                {eventInfo && <div className="mt-3 grid gap-2 rounded-lg border border-emerald-500/20 bg-emerald-950/20 p-3 text-xs font-tech sm:grid-cols-2">
                  <div><span className="text-slate-500">Date</span><div className="mt-1 text-slate-200">{formatDate(eventInfo.date)}</div></div>
                  <div><span className="text-slate-500">Venue</span><div className="mt-1 text-slate-200">{eventInfo.venue || "Not set"}</div></div>
                  <div><span className="text-slate-500">Time</span><div className="mt-1 text-slate-200">{[eventInfo.startTime, eventInfo.endTime].filter(Boolean).join(" – ") || "Not set"}</div></div>
                  <div><span className="text-slate-500">Rules</span><div className="mt-1 text-slate-200">{eventInfo.rules.length} rule(s)</div></div>
                </div>}
                {selectedEvent && <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-800 bg-[#050b0e] px-3 py-2.5">
                  <span className="text-xs font-tech text-slate-400">{loadingRecipients ? "Loading event participants…" : "Confirmed event participants"}</span>
                  <strong className="text-sm font-tech text-emerald-300">{loadingRecipients ? "…" : eventRecipients.length}</strong>
                </div>}
                <label className="mb-2 mt-4 block text-xs font-tech text-slate-400">Additional email IDs (comma, space or new-line separated)</label>
                <textarea value={manualEmails} onChange={(event) => setManualEmails(event.target.value)} rows={3} placeholder={"student1@example.com\nstudent2@example.com"} className="w-full rounded-lg border border-slate-700 bg-[#04090c] px-3 py-3 text-sm font-tech text-slate-100 outline-none placeholder:text-slate-600 focus:border-emerald-500"/>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                  <span className="text-[10px] font-tech uppercase tracking-wider text-slate-500">Unique recipients · individual delivery</span>
                  <span className="text-lg font-bold tabular-nums text-emerald-300">{recipients.length}</span>
                </div>
                <p className="mt-2 text-[10px] font-tech text-slate-600">Only confirmed registrations are included. Team members receive separate emails. Duplicate addresses are removed.</p>
              </section>

              <section className="rounded-xl border border-slate-800 bg-[#091116] p-4 sm:p-5">
                <div className="mb-4 flex items-center gap-2 text-[10px] font-tech font-bold uppercase tracking-[.2em] text-emerald-400"><Mail size={14}/> 02 · Email content</div>
                <label className="mb-2 block text-xs font-tech text-slate-400">Email subject</label>
                <input required maxLength={200} value={subject} onChange={(event) => setSubject(event.target.value)} className="mb-4 w-full rounded-lg border border-slate-700 bg-[#04090c] px-3 py-3 text-sm font-tech text-slate-100 outline-none focus:border-emerald-500"/>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-tech text-slate-400">HTML email source</label>
                  <button type="button" onClick={() => setPreview((value) => !value)} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-[10px] font-tech font-bold uppercase text-slate-300 hover:border-emerald-500/40"><Eye size={13}/>{preview ? "Edit HTML" : "Preview"}</button>
                </div>
                {preview ? <iframe title="Email preview" sandbox="" srcDoc={previewHtml} className="h-[520px] w-full rounded-lg border border-slate-700 bg-white"/> : <textarea required spellCheck={false} value={html} onChange={(event) => setHtml(event.target.value)} rows={20} className="w-full resize-y rounded-lg border border-slate-700 bg-[#030709] p-3 font-mono text-xs leading-relaxed text-emerald-100 outline-none focus:border-emerald-500"/>}
                <div className="mt-3 rounded-lg border border-slate-800 bg-[#050b0e] p-3">
                  <div className="mb-2 text-[10px] font-tech font-bold uppercase tracking-wider text-slate-400">Available placeholders</div>
                  <div className="flex flex-wrap gap-1.5">{["{{participantName}}","{{participantEmail}}","{{eventName}}","{{eventDate}}","{{venue}}","{{startTime}}","{{endTime}}","{{eventTime}}","{{rules}}"].map((token) => <code key={token} className="rounded bg-slate-800 px-2 py-1 text-[10px] text-emerald-300">{token}</code>)}</div>
                  <p className="mt-2 text-[10px] font-tech text-slate-600">Placeholders are filled separately for each recipient using the selected event's saved details. The rules placeholder becomes an HTML list.</p>
                </div>
              </section>

              <section className="rounded-xl border border-slate-800 bg-[#091116] p-4 sm:p-5">
                <div className="mb-4 flex items-center gap-2 text-[10px] font-tech font-bold uppercase tracking-[.2em] text-emerald-400"><Paperclip size={14}/> 03 · Attachments</div>
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-[#050b0e] px-4 py-7 text-center hover:border-emerald-500/50">
                  <FileText size={22} className="text-emerald-400"/>
                  <span className="text-xs font-tech font-bold text-slate-200">Choose attachments</span>
                  <span className="text-[10px] font-tech text-slate-500">Up to 5 files · 10 MB total</span>
                  <input type="file" multiple onChange={(event) => { addAttachments(event.target.files); event.currentTarget.value = ""; }} className="sr-only"/>
                </label>
                {attachments.length > 0 && <div className="mt-3 space-y-2">{attachments.map((file, index) => <div key={file.name + file.size + index} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#050b0e] px-3 py-2">
                  <div className="min-w-0"><div className="truncate text-xs font-tech text-slate-200">{file.name}</div><div className="text-[10px] text-slate-500">{formatBytes(file.size)}</div></div>
                  <button type="button" onClick={() => setAttachments((current) => current.filter((_item, i) => i !== index))} className="rounded-md p-2 text-slate-500 hover:bg-red-950/40 hover:text-red-300" aria-label={"Remove " + file.name}><Trash2 size={14}/></button>
                </div>)}</div>}
              </section>

              <button type="submit" disabled={sending || loadingRecipients || recipients.length === 0} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-5 py-4 text-sm font-tech font-bold uppercase tracking-wider text-[#03110b] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40">
                {sending ? <><LoaderCircle size={17} className="animate-spin"/> Sending campaign…</> : <><Send size={16}/> Send to {recipients.length} recipient(s)</>}
              </button>
              <p className="text-center text-[10px] font-tech text-slate-600">A confirmation prompt appears before sending. Emails are sent individually through the configured Amazon SES account.</p>
            </form>

            <aside className="space-y-5">
              {result && <section className="rounded-xl border border-emerald-500/30 bg-[#091611] p-4">
                <div className="flex items-center gap-2 text-sm font-tech font-bold text-emerald-300"><CheckCircle2 size={16}/> Campaign result</div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-[#050b0e] p-3"><div className="text-[10px] text-slate-500">Sent</div><div className="mt-1 text-2xl font-bold text-emerald-300">{result.sentCount}</div></div>
                  <div className="rounded-lg bg-[#050b0e] p-3"><div className="text-[10px] text-slate-500">Failed</div><div className="mt-1 text-2xl font-bold text-red-300">{result.failedCount}</div></div>
                </div>
                {result.failedRecipients.length > 0 && <div className="mt-3 space-y-1 text-[10px] font-tech text-red-300">{result.failedRecipients.map((item) => <div key={item.email}>{item.email} · {item.error}</div>)}</div>}
              </section>}

              <section className="rounded-xl border border-slate-800 bg-[#091116] p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[10px] font-tech font-bold uppercase tracking-[.2em] text-emerald-400"><History size={14}/> Campaign history</div>
                  <span className="text-[10px] text-slate-600">Latest 30</span>
                </div>
                {campaigns.length === 0 ? <div className="rounded-lg border border-slate-800 bg-[#050b0e] p-5 text-center text-xs font-tech text-slate-600">No campaigns sent yet.</div> : <div className="space-y-2">
                  {campaigns.map((campaign) => <article key={campaign.id} className="rounded-lg border border-slate-800 bg-[#050b0e] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><div className="truncate text-xs font-tech font-bold text-slate-200">{campaign.eventName}</div><div className="mt-1 line-clamp-2 text-[10px] text-slate-500">{campaign.subject}</div></div>
                      <span className={"shrink-0 rounded-full px-2 py-1 text-[9px] font-tech uppercase " + (campaign.status === "completed" ? "bg-emerald-500/10 text-emerald-300" : campaign.status === "partial" ? "bg-amber-500/10 text-amber-300" : "bg-red-500/10 text-red-300")}>{campaign.status}</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-[10px] font-tech text-slate-500">
                      <span>{campaign.sentCount}/{campaign.totalRecipients} sent · {campaign.failedCount} failed</span>
                      <span>{new Date(campaign.createdAt).toLocaleDateString("en-IN")}</span>
                    </div>
                    {campaign.attachments?.length > 0 && <div className="mt-2 flex items-center gap-1 text-[10px] text-slate-600"><Paperclip size={11}/>{campaign.attachments.length} attachment(s)</div>}
                  </article>)}
                </div>}
              </section>

              <section className="rounded-xl border border-slate-800 bg-[#091116] p-4">
                <div className="mb-2 flex items-center gap-2 text-[10px] font-tech font-bold uppercase tracking-wider text-slate-400"><Clock3 size={13}/> Sending rules</div>
                <ul className="space-y-2 text-[10px] font-tech leading-relaxed text-slate-500">
                  <li>• Confirmed event registrations only.</li>
                  <li>• One separate email per unique address; no CC/BCC exposure.</li>
                  <li>• Maximum 100 recipients per campaign.</li>
                  <li>• Maximum 5 attachments and 10 MB total.</li>
                  <li>• Delivery status and failed addresses are recorded.</li>
                </ul>
              </section>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
