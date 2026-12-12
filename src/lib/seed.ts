import { CATEGORIES, type Category, type NewReport, type ReportedTo } from "./report.ts";

/** Fixed so seeding is reproducible: demo dates fall in the 30 days before this. */
const REFERENCE_DATE = Date.parse("2026-12-12T20:00:00.000Z");
const DAY_MS = 86_400_000;
const JITTER_DEG = 0.006; // ~500 m

const NEIGHBORHOODS: ReadonlyArray<{ name: string; lat: number; lng: number }> = [
  { name: "Capitol Hill", lat: 47.6253, lng: -122.3222 },
  { name: "Ballard", lat: 47.6687, lng: -122.3847 },
  { name: "Fremont", lat: 47.6505, lng: -122.35 },
  { name: "University District", lat: 47.6615, lng: -122.3138 },
  { name: "Downtown", lat: 47.6062, lng: -122.3321 },
  { name: "Belltown", lat: 47.6142, lng: -122.346 },
  { name: "South Lake Union", lat: 47.627, lng: -122.3365 },
  { name: "Queen Anne", lat: 47.637, lng: -122.357 },
  { name: "Wallingford", lat: 47.6615, lng: -122.3346 },
  { name: "Green Lake", lat: 47.68, lng: -122.329 },
  { name: "Northgate", lat: 47.706, lng: -122.325 },
  { name: "Central District", lat: 47.608, lng: -122.3 },
  { name: "Beacon Hill", lat: 47.5681, lng: -122.311 },
  { name: "Columbia City", lat: 47.5596, lng: -122.2867 },
  { name: "West Seattle Junction", lat: 47.5615, lng: -122.3868 },
  { name: "Georgetown", lat: 47.548, lng: -122.322 },
  { name: "Rainier Beach", lat: 47.5137, lng: -122.26 },
];

// Real agencies and their public pages. No email addresses: demo data must not invent contacts.
const CONTACTS: Record<Category, ReportedTo> = {
  pothole: { name: "Seattle Department of Transportation (SDOT)", sourceUrl: "https://www.seattle.gov/transportation" },
  sidewalk: { name: "SDOT Street Use", sourceUrl: "https://www.seattle.gov/transportation/permits-and-services" },
  road_closure: { name: "Seattle Department of Transportation (SDOT)", sourceUrl: "https://www.seattle.gov/transportation" },
  transit: { name: "King County Metro", sourceUrl: "https://kingcounty.gov/en/dept/metro" },
  outage: { name: "Seattle City Light", sourceUrl: "https://www.seattle.gov/city-light" },
  streetlight: { name: "Seattle City Light", sourceUrl: "https://www.seattle.gov/city-light" },
  other: { name: "Seattle Customer Service Bureau", sourceUrl: "https://www.seattle.gov/customer-service-bureau" },
};

const TEMPLATES: Record<Category, ReadonlyArray<{ title: string; description: string }>> = {
  pothole: [
    { title: "Deep pothole in bike lane", description: "Cyclists are swerving into traffic to avoid it." },
    { title: "Pothole cluster at intersection", description: "Several potholes after the last rain; one is ankle-deep." },
    { title: "Sunken utility patch", description: "Old patch has sunk about 3 inches and keeps growing." },
  ],
  sidewalk: [
    { title: "Sidewalk closed, no detour", description: "Construction fencing blocks the sidewalk with no signed detour." },
    { title: "Heaved sidewalk panel", description: "Tree roots lifted a panel; wheelchairs can't get past." },
    { title: "Curb ramp blocked", description: "Curb ramp has been blocked by a dumpster for over a week." },
  ],
  road_closure: [
    { title: "Lane closed with no work happening", description: "Cones out for two weeks, no crews seen." },
    { title: "Unsigned road closure", description: "Street closed with no advance warning or detour signs." },
  ],
  transit: [
    { title: "Bus routinely too full to board", description: "Rush-hour buses pass the stop full most mornings." },
    { title: "Bus stop shelter damaged", description: "Shelter glass broken; no cover from rain." },
    { title: "Route detour not posted at stop", description: "Bus no longer stops here but there's no notice." },
  ],
  outage: [
    { title: "Repeated power outages", description: "Third outage this month on this block, usually in the evening." },
    { title: "Traffic signal dark after outage", description: "Signal has been out since the power blip this morning." },
  ],
  streetlight: [
    { title: "Streetlight out", description: "Light has been out for over a week; the block is very dark." },
    { title: "Streetlight flickering", description: "Light cycles on and off all night." },
  ],
  other: [
    { title: "Illegal dumping on planting strip", description: "Mattress and furniture left for several days." },
    { title: "Graffiti on retaining wall", description: "Large tag on the wall facing the sidewalk." },
  ],
};

/** mulberry32: small, fast, seedable PRNG (deterministic seeding, not crypto). */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, items: ReadonlyArray<T>): T {
  return items[Math.floor(rand() * items.length) % items.length];
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** Deterministic demo reports across real Seattle neighborhoods. Every category appears when count ≥ 7. */
export function generateDemoReports(count: number, seed: number): Array<NewReport & { createdAt: string }> {
  const rand = prng(seed);
  return Array.from({ length: count }, (_, i) => {
    const category = i < CATEGORIES.length ? CATEGORIES[i] : pick(rand, CATEGORIES);
    const hood = pick(rand, NEIGHBORHOODS);
    const template = pick(rand, TEMPLATES[category]);
    const reported = rand() < 0.6;
    const createdAt = new Date(REFERENCE_DATE - Math.floor(rand() * 30 * DAY_MS)).toISOString();
    const report: NewReport & { createdAt: string } = {
      category,
      title: template.title,
      description: template.description,
      lat: round(hood.lat + (rand() * 2 - 1) * JITTER_DEG, 5),
      lng: round(hood.lng + (rand() * 2 - 1) * JITTER_DEG, 5),
      address: `${hood.name}, Seattle`,
      status: reported ? "reported" : "open",
      createdAt,
    };
    if (reported) report.reportedTo = CONTACTS[category];
    return report;
  });
}
