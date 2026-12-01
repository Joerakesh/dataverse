import { SYMPOSIUM_EVENTS } from "@/src/data/events";
import { EVENT_BUILDING, EVENT_DATE, EVENT_SCHEDULE } from "@/src/data/schedule";

export type InitialEvent = {
  name: string;
  slug: string;
  category: string;
  shortDescription?: string;
  description: string;
  rules?: string[];
  teamSize?: { min: number; max: number };
  venue?: string;
  date?: Date;
  startTime?: string;
  endTime?: string;
  coordinators?: { name: string }[];
  registrationOpen?: boolean;
  status?: "draft" | "published" | "archived";
  image?: string;
  displayOrder?: number;
};

export const initialEvents: InitialEvent[] = SYMPOSIUM_EVENTS.map((event) => {
  const schedule = EVENT_SCHEDULE.find((item) => item.slug === event.slug);

  return {
    name: event.name + " - " + event.tagline,
    slug: event.slug,
    category: event.category,
    shortDescription: event.description.slice(0, 240),
    description: event.description,
    rules: event.rules,
    teamSize: { min: event.minTeam, max: event.maxTeam },
    venue: schedule ? schedule.venue + ", " + EVENT_BUILDING : EVENT_BUILDING,
    date: new Date("2026-12-04T00:00:00+05:30"),
    startTime: schedule?.startTime,
    endTime: schedule?.endTime,
    coordinators: schedule?.coordinators.map((name) => ({ name })) ?? [],
    registrationOpen: true,
    status: "published",
    image: event.character.image,
    displayOrder: Number(event.id),
  };
});
