export interface EventScheduleItem {
  slug: string;
  eventName: string;
  eventTitle: string;
  startTime: string;
  endTime: string;
  venue: string;
  coordinators: string[];
}

export const EVENT_DATE = "4 December 2026";
export const EVENT_BUILDING = "Centenary Building, Loyola College, Chennai";

export const EVENT_SCHEDULE: EventScheduleItem[] = [
  {
    slug: "data-nova-project-presentation",
    eventName: "Data Nova",
    eventTitle: "Project Presentation",
    startTime: "10:00 AM",
    endTime: "11:30 AM",
    venue: "2nd Floor, Room 212",
    coordinators: ["Vinosh J", "Melvin Benito S", "Mervin Jude"],
  },
  {
    slug: "infinity-decode-connections",
    eventName: "Infinity Decode",
    eventTitle: "Connection",
    startTime: "10:00 AM",
    endTime: "11:30 AM",
    venue: "Auditorium",
    coordinators: ["Thenmozhi", "A. Godwin Rufus", "Joe Rakesh A"],
  },
  {
    slug: "brand-new-hunt-treasure-hunt",
    eventName: "Brand New Hunt",
    eventTitle: "Treasure Hunt",
    startTime: "11:00 AM",
    endTime: "12:00 PM",
    venue: "Language Lab (CAG 07), Ground Floor",
    coordinators: ["Harish Ragavendra S", "Reymond A", "Nitin Xavier"],
  },
  {
    slug: "visquest-data-visualisation",
    eventName: "VisQuest",
    eventTitle: "Data Visualization",
    startTime: "11:30 AM",
    endTime: "12:30 PM",
    venue: "2nd Floor, Room 210",
    coordinators: ["Blessy Rebekah L", "Anne Rose AR", "Jersha Rachel M. D"],
  },
  {
    slug: "agentops-ai-agent-hackathon",
    eventName: "AgentOps",
    eventTitle: "Hackathon",
    startTime: "01:00 PM",
    endTime: "03:00 PM",
    venue: "Language Lab (CAG 07), Ground Floor",
    coordinators: ["Sylvester Jones N", "R. Selva Rajes", "Amrit Rosarin"],
  },
  {
    slug: "pitch-storm-shark-tank",
    eventName: "Pitch Storm",
    eventTitle: "Shark Tank",
    startTime: "01:00 PM",
    endTime: "02:30 PM",
    venue: "2nd Floor, Room 212",
    coordinators: ["J. Michael Deepak", "Joe Jerome V"],
  },
  {
    slug: "intelliquest-quiz",
    eventName: "Intelliquest",
    eventTitle: "Quiz",
    startTime: "01:30 PM",
    endTime: "02:30 PM",
    venue: "Auditorium",
    coordinators: ["Blesson F", "Remo R", "Vinix A", "Mariya Johnet R"],
  },
  {
    slug: "dark-quest-blindfold-clues",
    eventName: "Dark Quest",
    eventTitle: "Dark Quest",
    startTime: "02:00 PM",
    endTime: "03:00 PM",
    venue: "2nd Floor, Room 210",
    coordinators: ["Shiny Immaculate D", "J. Maria Pradeesha", "Haizel Janani J. J."],
  },
];

export const LUNCH_BREAK = {
  startTime: "12:30 PM",
  endTime: "01:00 PM",
  title: "Lunch Break",
};
