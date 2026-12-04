import { NextResponse } from "next/server";
import Event from "@/models/Event";
import { connectDB } from "@/src/lib/mongodb";
import { requirePermission } from "@/src/lib/authorization";

const EVENT_SCHEDULE = [
  {
    slug: "data-nova-project-presentation",
    name: "Data Nova",
    startTime: "10:00 AM",
    endTime: "11:30 AM",
    venue: "Room 212, 2nd Floor, Centenary Building, Loyola College, Chennai",
    coordinators: ["Vinosh J", "Melvin Benito S", "Mervin Jude"],
  },
  {
    slug: "infinity-decode-connections",
    name: "Infinity Decode",
    startTime: "10:00 AM",
    endTime: "11:30 AM",
    venue: "Auditorium, Centenary Building, Loyola College, Chennai",
    coordinators: ["Thenmozhi", "A. Godwin Rufus", "Joe Rakesh A"],
  },
  {
    slug: "brand-new-hunt-treasure-hunt",
    name: "Brand New Hunt",
    startTime: "11:00 AM",
    endTime: "12:00 PM",
    venue: "Language Lab (CAG 07), Ground Floor, Centenary Building, Loyola College, Chennai",
    coordinators: ["Harish Ragavendra S", "Reymond A", "Nitin Xavier"],
  },
  {
    slug: "visquest-data-visualisation",
    name: "VisQuest",
    startTime: "11:30 AM",
    endTime: "12:30 PM",
    venue: "Room 210, 2nd Floor, Centenary Building, Loyola College, Chennai",
    coordinators: ["Blessy Rebekah L", "Anne Rose AR", "Jersha Rachel M. D"],
  },
  {
    slug: "agentops-ai-agent-hackathon",
    name: "AgentOps",
    startTime: "01:00 PM",
    endTime: "03:00 PM",
    venue: "Language Lab (CAG 07), Ground Floor, Centenary Building, Loyola College, Chennai",
    coordinators: ["Sylvester Jones N", "R. Selva Rajes", "Amrit Rosarin"],
  },
  {
    slug: "pitch-storm-shark-tank",
    name: "Pitch Storm",
    startTime: "01:00 PM",
    endTime: "02:30 PM",
    venue: "Room 212, 2nd Floor, Centenary Building, Loyola College, Chennai",
    coordinators: ["J. Michael Deepak", "Joe Jerome V"],
  },
  {
    slug: "intelliquest-quiz",
    name: "Intelliquest",
    startTime: "01:30 PM",
    endTime: "02:30 PM",
    venue: "Auditorium, Centenary Building, Loyola College, Chennai",
    coordinators: ["Blesson F", "Remo R", "Vinix A", "Mariya Johnet R"],
  },
  {
    slug: "dark-quest-blindfold-clues",
    name: "Dark Quest",
    startTime: "02:00 PM",
    endTime: "03:00 PM",
    venue: "Room 210, 2nd Floor, Centenary Building, Loyola College, Chennai",
    coordinators: ["Shiny Immaculate D", "J. Maria Pradeesha", "Haizel Janani J. J."],
  },
];

export async function POST() {
  try {
    await requirePermission("events:manage");
    const mongoose = await connectDB();
    const db = mongoose.connection.db;
    if (!db) throw new Error("Database connection is unavailable.");

    const eventDate = new Date("2026-12-04T00:00:00+05:30");
    const importedAt = new Date();

    const eventResults = await Promise.all(
      EVENT_SCHEDULE.map(async (item) => {
        const result = await Event.updateOne(
          { slug: item.slug },
          {
            $set: {
              date: eventDate,
              startTime: item.startTime,
              endTime: item.endTime,
              venue: item.venue,
              coordinators: item.coordinators.map((name) => ({ name })),
            },
          },
        );
        return { slug: item.slug, matched: result.matchedCount, modified: result.modifiedCount };
      }),
    );

    const scheduleCollection = db.collection("eventschedules");
    const scheduleEntries = [
      ...EVENT_SCHEDULE.map((item) => ({
        ...item,
        date: eventDate,
        dateKey: "2026-12-04",
        type: "event",
        coordinators: item.coordinators,
        updatedAt: importedAt,
      })),
      {
        slug: "lunch-break-2026-12-04",
        name: "Lunch Break",
        date: eventDate,
        dateKey: "2026-12-04",
        startTime: "12:30 PM",
        endTime: "01:00 PM",
        venue: "Centenary Building, Loyola College, Chennai",
        coordinators: [],
        type: "break",
        updatedAt: importedAt,
      },
    ];

    // Remove the earlier mistaken December 1 schedule entries before saving the corrected date.
    await scheduleCollection.deleteMany({ dateKey: "2026-12-01" });

    const writes = await Promise.all(
      scheduleEntries.map((entry) =>
        scheduleCollection.updateOne(
          { slug: entry.slug, dateKey: "2026-12-04" },
          { $set: entry },
          { upsert: true },
        ),
      ),
    );

    const unmatched = eventResults.filter((item) => item.matched === 0).map((item) => item.slug);
    return NextResponse.json({
      success: true,
      total: scheduleEntries.length,
      updatedEvents: eventResults.filter((item) => item.matched > 0).length,
      unmatched,
      scheduleUpserts: writes.length,
      message: "Saved 8 event timings and the lunch break to MongoDB. " +
        eventResults.filter((item) => item.matched > 0).length + " of 8 event records matched.",
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ success: false, message: "You do not have permission to manage events." }, { status: 403 });
    }
    console.error("December 4 schedule import error:", error);
    return NextResponse.json({ success: false, message: "Unable to import the schedule." }, { status: 500 });
  }
}
