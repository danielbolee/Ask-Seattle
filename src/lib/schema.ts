import { z } from "zod";

// Categories used by Seattle's Find It, Fix It / Customer Service Requests open data.
export const CITY_CATEGORIES = [
  "Pothole",
  "Streetlight Maintenance",
  "Street Sign Maintenance",
  "Traffic Signal Maintenance",
  "Damaged Sidewalk",
  "Clogged Storm Drain",
  "Illegal Dumping / Needles",
  "Graffiti",
  "Public Litter and Recycling Cans",
  "Unauthorized Encampment",
  "Abandoned Vehicle/72hr Parking Ordinance",
  "Scooter or Bike Share Issue",
  "Overgrown Vegetation",
  "Parks and Recreation Maintenance",
  "Bicycle Facility Maintenance",
  "Dead Animal",
  "Nightlife Noise Complaint",
  "Animal Noise",
  "Nuisance Dogs in a Park",
  "Business Related Complaint",
  "Taxi, TNC, or Limousine Complaint or Compliment",
] as const;

// What kind of issue this is. Drives wording and whether it can go on the public map.
export const ISSUE_TYPES = ["public", "business", "neighbor", "other"] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

// Step 1: a fast model turns the resident's words into English search queries.
export const PlanSchema = z.object({
  queries: z
    .array(z.string())
    .describe("Two short English web search queries to find who has authority over this issue in Seattle or Washington State and how to file a complaint or get help"),
  issue_type: z
    .enum(ISSUE_TYPES)
    .describe("public: streets, utilities, parks, transit, public spaces. business: a complaint about a company, landlord, contractor, employer or other business. neighbor: a dispute with or concern about a private individual or household. other: anything else."),
  possible_emergency: z
    .boolean()
    .describe("True if this could be an immediate danger to life or safety"),
  city_category: z
    .enum([...CITY_CATEGORIES, "none"])
    .describe("The closest matching city service request category, or 'none' if nothing fits. Most business and neighbor issues are 'none'."),
  topic_query: z
    .string()
    .describe("A 2-5 word English phrase for finding recent local news about this kind of problem, e.g. 'Seattle potholes' or 'Seattle power outage'"),
  map_query: z
    .string()
    .describe("The location rewritten for a geocoder, e.g. 'Rainier Ave S & S Genesee St, Seattle, WA' (use '&' for intersections) or 'Cal Anderson Park, Seattle, WA'. Empty if no location was given."),
});

// Step 2: the answer, written only from the search results.
export const AnswerSchema = z.object({
  emergency: z.boolean(),
  emergency_note: z
    .string()
    .describe("If emergency is true, one sentence telling the resident to call 911 and why. Otherwise empty."),
  agency: z
    .string()
    .describe("Name of the agency, office or organization best placed to act on this"),
  summary: z
    .string()
    .describe("One or two sentences: who handles this and why, in the resident's language"),
  jurisdiction_note: z
    .string()
    .describe("If who to tell depends on a detail (city street vs state highway; tenant vs owner; licensed vs unlicensed contractor), say so briefly. For neighbor and business issues, mention a reasonable first step such as raising it directly or free mediation, if a source supports it. Otherwise empty."),
  channels: z.array(
    z.object({
      label: z.string().describe("Short button label, e.g. 'Report online' or 'Call 206-684-3000'"),
      type: z.enum(["web", "phone", "app", "email"]),
      value: z.string().describe("The URL, phone number or email address exactly as it appears in a source"),
      source: z.number().describe("Number of the source this channel came from"),
    }),
  ),
  draft_report: z
    .string()
    .describe("A ready-to-paste report or complaint in the resident's language: what happened, where, when, and what they want done. Factual and calm; no accusations beyond what the resident said. Use [brackets] for details the resident must fill in."),
  sources_used: z.array(z.number()).describe("Numbers of the sources the answer relies on"),
  confidence: z.enum(["high", "medium", "low"]),
  caveat: z
    .string()
    .describe("Anything the sources did not settle, or empty if nothing"),
});

export type Plan = z.infer<typeof PlanSchema>;
export type Answer = z.infer<typeof AnswerSchema>;

// full: the whole page was read with Tavily Extract, not just a search snippet.
export type Source = { n: number; title: string; url: string; full?: boolean };

// "Is it just me?": how widely this problem is being reported.
export type Mention = { title: string; url: string; date?: string; kind: "news" | "community" };
export type Signal = {
  issueType: IssueType;
  level: "widespread" | "some" | "first";
  headline: string;
  category: string | null;
  center: { lat: number; lng: number; label: string } | null;
  radiusMeters: number;
  nearby: { count: number; open: number; capped: boolean } | null;
  recentNearby: { address: string; date: string; status: string }[];
  citywide30: number | null;
  weekly: { weekStart: string; count: number }[];
  mentions: Mention[];
};

// Events streamed from the API route to the page, one JSON object per line.
export type StreamEvent =
  | { type: "step"; text: string }
  | { type: "queries"; queries: string[] }
  | { type: "sources"; sources: Source[] }
  | { type: "signal"; signal: Signal }
  | { type: "result"; result: Answer }
  | { type: "error"; message: string };
