import React from "react";
import { CalendarDays, Clock, MapPin, Users, Utensils } from "lucide-react";
import { EVENT_BUILDING, EVENT_DATE, EVENT_SCHEDULE, LUNCH_BREAK } from "@/src/data/schedule";

function EventCard({ event }: { event: (typeof EVENT_SCHEDULE)[number] }) {
  return (
    <article className="doom-card rounded-xl border border-emerald-500/25 bg-[#07100c]/90 p-5 transition-all hover:border-emerald-400/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded bg-emerald-950 px-2.5 py-1 text-[10px] font-tech font-bold uppercase tracking-widest text-emerald-300">
          {event.startTime} – {event.endTime}
        </span>
        <span className="flex items-center gap-1.5 text-[11px] font-tech text-slate-400">
          <MapPin size={13} className="text-emerald-400" /> {event.venue}
        </span>
      </div>
      <h3 className="mt-3 font-avengers text-2xl tracking-wide text-slate-100">{event.eventTitle}</h3>
      <p className="mt-0.5 font-tech text-xs font-semibold text-emerald-300">{event.eventName}</p>
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="mb-2 flex items-center gap-1.5 text-[10px] font-tech font-bold uppercase tracking-wider text-slate-500">
          <Users size={12} className="text-emerald-400" /> Coordinators
        </p>
        <p className="font-tech text-xs leading-relaxed text-slate-300">{event.coordinators.join(" • ")}</p>
      </div>
    </article>
  );
}

export default function Timeline() {
  const morningEvents = EVENT_SCHEDULE.slice(0, 4);
  const afternoonEvents = EVENT_SCHEDULE.slice(4);

  return (
    <section id="schedule" className="relative overflow-hidden border-y border-emerald-500/20 bg-[#05080c] py-20 sm:py-24">
      <div className="pointer-events-none absolute -right-40 top-1/4 h-96 w-96 rounded-full bg-emerald-400/[0.06] blur-[130px]" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <header className="mx-auto mb-12 max-w-3xl text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded border border-emerald-500/30 bg-emerald-950/70 px-3 py-1 text-xs font-tech font-bold uppercase tracking-widest text-emerald-400">
            <CalendarDays size={14} /> Event day • {EVENT_DATE}
          </div>
          <h2 className="font-avengers text-5xl italic tracking-wider text-avengers-chrome sm:text-7xl">EVENT SCHEDULE</h2>
          <p className="mt-3 font-tech text-sm leading-relaxed text-slate-400 sm:text-base">
            Find your event time, venue and student coordinators. All venues are in {EVENT_BUILDING}.
          </p>
          <p className="mt-1 font-tech text-xs text-emerald-300/80">Room 212 is on the second floor.</p>
        </header>

        <section aria-labelledby="morning-session">
          <div className="mb-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-emerald-500/20" />
            <h3 id="morning-session" className="font-avengers text-2xl tracking-widest text-emerald-300">MORNING SESSION</h3>
            <span className="h-px flex-1 bg-emerald-500/20" />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {morningEvents.map((event) => <EventCard key={event.slug} event={event} />)}
          </div>
        </section>

        <div className="my-8 flex items-center justify-center gap-3 rounded-xl border border-amber-500/25 bg-amber-950/20 px-4 py-4 text-center">
          <Utensils size={18} className="shrink-0 text-amber-300" />
          <div>
            <p className="font-avengers text-lg tracking-wider text-amber-200">{LUNCH_BREAK.title}</p>
            <p className="font-tech text-xs text-amber-100/70">{LUNCH_BREAK.startTime} – {LUNCH_BREAK.endTime}</p>
          </div>
        </div>

        <section aria-labelledby="afternoon-session">
          <div className="mb-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-emerald-500/20" />
            <h3 id="afternoon-session" className="font-avengers text-2xl tracking-widest text-emerald-300">AFTERNOON SESSION</h3>
            <span className="h-px flex-1 bg-emerald-500/20" />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {afternoonEvents.map((event) => <EventCard key={event.slug} event={event} />)}
          </div>
        </section>

        <p className="mt-8 flex items-center justify-center gap-2 text-center font-tech text-[11px] text-slate-500">
          <Clock size={13} className="text-emerald-400" /> Please arrive at your venue a few minutes before the scheduled start time.
        </p>
      </div>
    </section>
  );
}
