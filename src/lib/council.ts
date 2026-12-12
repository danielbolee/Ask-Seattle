// Finds the resident's City Council district and current councilmember.
// District: from the city's service request data near the location.
// Councilmember: read live from seattle.gov with Tavily Extract, so names are never stale.

import { tavilyExtract } from "./tavily";
import type { Council } from "./schema";

const CITY_DATA = "https://data.seattle.gov/resource/5ngg-rpne.json";
const MEMBERS_PAGE = "https://www.seattle.gov/council/members";
const HOUR_MS = 60 * 60 * 1000;

type Roster = { members: Map<string, { name: string; pageUrl: string }>; email: string };
let cached: { at: number; roster: Roster } | undefined;

export function parseRoster(markdown: string): Roster {
  const members = new Map<string, { name: string; pageUrl: string }>();
  for (const m of markdown.matchAll(/District (\d):\s*\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    members.set(m[1], { name: m[2].trim(), pageUrl: m[3] });
  }
  const email = markdown.match(/mailto:([\w.+-]+@seattle\.gov)/i)?.[1] ?? "";
  return { members, email };
}

async function roster(): Promise<Roster | null> {
  if (cached && Date.now() - cached.at < HOUR_MS) return cached.roster;
  const pages = await tavilyExtract([MEMBERS_PAGE]);
  const page = pages.get(MEMBERS_PAGE) ?? [...pages.values()][0];
  if (!page) return null;
  const parsed = parseRoster(page);
  if (parsed.members.size === 0 || !parsed.email) return null;
  cached = { at: Date.now(), roster: parsed };
  return parsed;
}

async function districtAt(lat: number, lng: number): Promise<string | null> {
  const url = new URL(CITY_DATA);
  const since = new Date(Date.now() - 365 * 24 * HOUR_MS).toISOString().slice(0, 19);
  url.searchParams.set("$select", "councildistrict, count(*) as n");
  url.searchParams.set(
    "$where",
    `within_circle(latitude_longitude, ${lat}, ${lng}, 300) AND createddate > '${since}' AND councildistrict IS NOT NULL`,
  );
  url.searchParams.set("$group", "councildistrict");
  url.searchParams.set("$order", "n DESC");
  url.searchParams.set("$limit", "1");
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  const rows = (await res.json()) as { councildistrict?: string }[];
  const district = rows[0]?.councildistrict?.trim();
  return district && /^[1-7]$/.test(district) ? district : null;
}

export async function councilFor(center: { lat: number; lng: number }): Promise<Council | null> {
  const [district, list] = await Promise.all([districtAt(center.lat, center.lng), roster()]);
  if (!district || !list) return null;
  const member = list.members.get(district);
  if (!member) return null;
  return { district, name: member.name, pageUrl: member.pageUrl, email: list.email, sourceUrl: MEMBERS_PAGE };
}
