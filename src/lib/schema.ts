import { z } from "zod";
import { GardeningIntentSchema, type GardeningIntent } from "./gardeningIntent.ts";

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
export const ISSUE_TYPES = ["public", "business", "neighbor", "ask", "other"] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

// Step 1: a fast model turns the resident's words into English search queries.
// Business categories used by the Washington Attorney General's consumer complaint data.
export const BUSINESS_CATEGORIES = [
  "Contractors",
  "Residential Landlord",
  "Restaurants and Bars",
  "Retail Sales",
  "Electronic Shopping",
  "Auto Sales",
  "Auto Repair",
  "Motor Vehicle Towing",
  "Parking Lots & Garages",
  "Health Care",
  "Health and Diet Clubs",
  "Personal Care Services",
  "Telecommunications",
  "Broadband Providers",
  "Insurance",
  "Commercial Banking",
  "Credit Card Issuers",
  "Collections",
  "Financing",
  "Mortgage Lending",
  "Real Estate Agents & Agencies",
  "Home and Condo owner associations",
  "Moving Companies",
  "Travel",
  "Taxi Service",
  "Educational Services",
  "Legal Services",
  "Exterminating & pest control Services",
] as const;

export const NEIGHBOR_TOPICS = [
  "Noise",
  "Barking or loose pets",
  "Property upkeep or junk",
  "Trees, fences or property lines",
  "Parking",
  "Smoke or odors",
  "Harassment or threats",
  "Suspected unpermitted construction",
] as const;

export const PlanSchema = z.object({
  gardening: GardeningIntentSchema,
  queries: z
    .array(z.string())
    .describe("Two short English web search queries to find who has authority over this issue in Seattle or Washington State and how to file a complaint or get help"),
  issue_type: z
    .enum(ISSUE_TYPES)
    .describe("ask: the resident wants something new or changed rather than something broken fixed (more courts, a new crosswalk, a bus route, a policy change). public: something existing is broken, unsafe or dirty in streets, utilities, parks, transit, public spaces. business: a complaint about a company, landlord, contractor, employer or other business. neighbor: a dispute with or concern about a private individual or household. other: anything else."),
  possible_emergency: z
    .boolean()
    .describe("True if this could be an immediate danger to life or safety"),
  city_category: z
    .enum([...CITY_CATEGORIES, "none"])
    .describe("The city service request category whose reports are about this same problem, or 'none'. Pick one only when other reports in that category would be the same kind of thing the resident is describing (a pothole report for a pothole). Use 'none' for requests for something new (a new court, crosswalk, bus route, more police), for policy opinions, and for most business and neighbor issues: counting unrelated maintenance reports would mislead the resident."),
  business_category: z
    .enum([...BUSINESS_CATEGORIES, "none"])
    .describe("For business issues, the closest consumer-complaint category for the business involved. 'none' for other issue types or if nothing fits."),
  business_name: z
    .string()
    .describe("The name of the business the resident named, exactly as they wrote it. Empty if they did not name one. Never a private individual's name."),
  neighbor_topic: z
    .enum([...NEIGHBOR_TOPICS, "none"])
    .describe("For neighbor issues, the closest topic. 'none' for other issue types or if nothing fits."),
  ask_topic: z
    .string()
    .describe("For asks only: the thing wanted, as a short lowercase plural noun phrase with no verbs or words like 'more' or 'new', e.g. 'basketball courts', 'crosswalks', 'protected bike lanes', 'public restrooms'. Empty for other issue types."),
  ask_area: z
    .string()
    .describe("For asks only: the Seattle neighborhood it concerns, by its common full name, e.g. 'South Lake Union', 'Capitol Hill', 'Ballard'. 'Seattle' if citywide or unknown. Empty for other issue types."),
  topic_query: z
    .string()
    .describe("A 3-6 word English phrase naming the specific complaint, for finding local news and public posts from other people with the same problem, e.g. 'Seattle potholes', 'Seattle neighbor barking dog complaint', 'Seattle contractor took deposit scam'. Describe the problem itself, not the agency that handles it."),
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
export type Mention = {
  title: string;
  url: string;
  date?: string;
  kind: "news" | "community" | "social" | "reviews";
};

// Official complaint records for issues outside the city's Find It, Fix It data.
export type OfficialData = {
  category: string | null;
  businessName: string;
  namedCount: number | null;
  categoryCount: number | null;
  stats: { value: string; label: string }[];
  trend: { label: string; count: number }[];
  trendCaption: string;
  rows: { text: string; date: string; status: string }[];
  rowsCaption: string;
  source: string;
};

// Evidence that other people want the same new thing.
export type AskData = {
  topic: string;
  area: string;
  petitions: { title: string; url: string; signatures: number | null }[];
  cityInput: { title: string; url: string; date?: string }[];
};

// The resident's City Council district and councilmember, read live from seattle.gov.
export type Council = {
  district: string;
  name: string;
  pageUrl: string;
  email: string;
  sourceUrl: string;
};

// People using this app who said the same kind of issue is happening to them.
export type Tally = { key: string; label: string; count30: number };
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
  official: OfficialData | null;
  ask: AskData | null;
  council: Council | null;
  tally: Tally | null;
};

// Events streamed from the API route to the page, one JSON object per line.
export type StreamEvent =
  | { type: "step"; text: string }
  | { type: "queries"; queries: string[] }
  | { type: "sources"; sources: Source[] }
  | { type: "signal"; signal: Signal }
  | { type: "gardening"; intent: GardeningIntent | null }
  | { type: "result"; result: Answer }
  | { type: "error"; message: string };
