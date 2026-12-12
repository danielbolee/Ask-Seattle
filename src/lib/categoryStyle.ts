import type { Category } from "./report.ts";

/** Display label and pin color per category. Colors are ≥3:1 against the light basemap. */
export const CATEGORY_STYLE: Record<Category, { label: string; color: string }> = {
  pothole: { label: "Potholes", color: "#A63D2A" },
  sidewalk: { label: "Sidewalks", color: "#6E45A8" },
  road_closure: { label: "Road closures", color: "#B35C00" },
  transit: { label: "Transit", color: "#0B6FA4" },
  outage: { label: "Power outages", color: "#7A6200" },
  streetlight: { label: "Streetlights", color: "#00756F" },
  other: { label: "Other", color: "#566370" },
};

const UNITS: ReadonlyArray<[ms: number, name: string]> = [
  [86_400_000, "day"],
  [3_600_000, "hour"],
  [60_000, "minute"],
];

/** "just now", "1 minute ago", "3 hours ago", "3 days ago". */
export function relativeAge(iso: string, now: Date): string {
  const elapsed = now.getTime() - Date.parse(iso);
  for (const [ms, name] of UNITS) {
    const n = Math.floor(elapsed / ms);
    if (n >= 1) return `${n} ${name}${n === 1 ? "" : "s"} ago`;
  }
  return "just now";
}
