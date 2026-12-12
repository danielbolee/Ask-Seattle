// Shared contract between the map (William) and the conversational flow (Daniel).
// Changing a field here changes the API: coordinate before editing.

export const CATEGORIES = [
  "pothole",
  "sidewalk",
  "road_closure",
  "transit",
  "outage",
  "streetlight",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const STATUSES = ["open", "reported"] as const;
export type Status = (typeof STATUSES)[number];

export type ReportedTo = { name: string; email?: string; sourceUrl?: string };

export type Report = {
  id: string; // uuid
  createdAt: string; // ISO 8601
  category: Category;
  title: string;
  description: string;
  lat: number;
  lng: number;
  address?: string;
  status: Status;
  reportedTo?: ReportedTo; // required when status is "reported"
  isDemo: boolean; // seeded demo data; always false for reports created via POST
};

/** Body of POST /api/reports. The server sets id, createdAt and isDemo. */
export type NewReport = Omit<Report, "id" | "createdAt" | "isDemo">;

/** Rough bounding box of the City of Seattle. */
export const SEATTLE_BOUNDS = {
  minLat: 47.48,
  maxLat: 47.74,
  minLng: -122.46,
  maxLng: -122.22,
} as const;

export function isCategory(v: unknown): v is Category {
  return typeof v === "string" && (CATEGORIES as readonly string[]).includes(v);
}
