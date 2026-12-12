// "Is it just me?" signal: how many other people are reporting this problem.
// Combines Seattle's open Customer Service Requests data (the Find It, Fix It feed)
// with recent local news and neighborhood blog posts found through Tavily.

import { COMMUNITY_DOMAINS, tavilySearch, type TavilyResult } from "./tavily";
import type { IssueType, Mention, Signal } from "./schema";

const CITY_DATA = "https://data.seattle.gov/resource/5ngg-rpne.json";
const GEOCODER =
  "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates";
const SEATTLE_EXTENT = "-122.46,47.48,-122.22,47.74";
const RADIUS_METERS = 800; // about half a mile
const NEARBY_CAP = 200;
const OPEN_STATUSES = new Set(["New", "Open", "Reported", "Duplicate (Open)"]);
const DAY_MS = 24 * 60 * 60 * 1000;

// Socrata stores floating timestamps: no timezone suffix.
function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 19);
}

function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

async function cityQuery<T>(params: Record<string, string>): Promise<T[]> {
  const url = new URL(CITY_DATA);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`City data request failed (${res.status})`);
  return (await res.json()) as T[];
}

async function geocode(query: string): Promise<Signal["center"]> {
  if (!query.trim()) return null;
  const url = new URL(GEOCODER);
  url.searchParams.set("SingleLine", query);
  url.searchParams.set("f", "json");
  url.searchParams.set("maxLocations", "1");
  url.searchParams.set("searchExtent", SEATTLE_EXTENT);
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    candidates?: { address: string; score: number; location: { x: number; y: number } }[];
  };
  const best = data.candidates?.[0];
  if (!best || best.score < 80) return null;
  return { lat: best.location.y, lng: best.location.x, label: best.address };
}

type NearbyRow = { createddate: string; servicerequeststatusname: string; location?: string };

async function nearbyReports(category: string, center: NonNullable<Signal["center"]>) {
  const rows = await cityQuery<NearbyRow>({
    $select: "createddate,servicerequeststatusname,location",
    $where: `webintakeservicerequests=${quote(category)} AND createddate > '${daysAgo(30)}' AND within_circle(latitude_longitude, ${center.lat}, ${center.lng}, ${RADIUS_METERS})`,
    $order: "createddate DESC",
    $limit: String(NEARBY_CAP),
  });
  return {
    nearby: {
      count: rows.length,
      open: rows.filter((r) => OPEN_STATUSES.has(r.servicerequeststatusname)).length,
      capped: rows.length === NEARBY_CAP,
    },
    recentNearby: rows.slice(0, 4).map((r) => ({
      address: (r.location ?? "").replace(/, SEATTLE, WA.*$/i, ""),
      date: r.createddate,
      status: r.servicerequeststatusname,
    })),
  };
}

// Eight weekly buckets ending today, plus the 30-day citywide total.
async function citywideTrend(category: string) {
  const rows = await cityQuery<{ day: string; count: string }>({
    $select: "date_trunc_ymd(createddate) as day, count(*) as count",
    $where: `webintakeservicerequests=${quote(category)} AND createddate > '${daysAgo(56)}'`,
    $group: "day",
    $order: "day",
    $limit: "100",
  });
  const now = Date.now();
  const weekly = Array.from({ length: 8 }, (_, i) => ({
    weekStart: new Date(now - (8 - i) * 7 * DAY_MS).toISOString().slice(0, 10),
    count: 0,
  }));
  let citywide30 = 0;
  for (const row of rows) {
    const age = (now - new Date(row.day).getTime()) / DAY_MS;
    const n = Number(row.count) || 0;
    if (age <= 30) citywide30 += n;
    const bucket = 7 - Math.floor(age / 7);
    if (bucket >= 0 && bucket < 8) weekly[bucket].count += n;
  }
  return { weekly, citywide30 };
}

function toMention(result: TavilyResult, kind: Mention["kind"]): Mention {
  return { title: result.title, url: result.url, date: result.published_date, kind };
}

function isHomepage(url: string): boolean {
  try {
    return new URL(url).pathname.replace(/\/+$/, "") === "";
  } catch {
    return true;
  }
}

async function findMentions(topicQuery: string): Promise<Mention[]> {
  if (!topicQuery.trim()) return [];
  const [news, community] = await Promise.all([
    tavilySearch(topicQuery, { topic: "news", time_range: "month", max_results: 4 }).catch(
      () => [],
    ),
    tavilySearch(`${topicQuery} neighbors`, {
      include_domains: COMMUNITY_DOMAINS,
      time_range: "year",
      max_results: 3,
    }).catch(() => []),
  ]);
  const seen = new Set<string>();
  const mentions: Mention[] = [];
  for (const m of [
    ...news.map((r) => toMention(r, "news")),
    ...community.map((r) => toMention(r, "community")),
  ]) {
    const key = m.title.toLowerCase().slice(0, 60);
    if (isHomepage(m.url)) continue; // a site's front page is not a post about this problem
    if (seen.has(key) || seen.has(m.url)) continue;
    seen.add(key);
    seen.add(m.url);
    mentions.push(m);
  }
  return mentions.slice(0, 6);
}

function summarize(
  nearby: Signal["nearby"],
  citywide30: number | null,
  mentions: Mention[],
): Pick<Signal, "level" | "headline"> {
  const near = nearby?.count ?? 0;
  const news = mentions.filter((m) => m.kind === "news").length;
  const nearText = nearby?.capped ? `${near}+` : String(near);

  if (near >= 5 || (near >= 2 && news >= 2)) {
    return {
      level: "widespread",
      headline: `It's not just you. ${nearText} similar reports near here in the last 30 days.`,
    };
  }
  if (near >= 1) {
    return {
      level: "some",
      headline: `A few others have noticed. ${nearText} similar ${near === 1 ? "report" : "reports"} near here in the last 30 days.`,
    };
  }
  if ((citywide30 ?? 0) >= 50) {
    return {
      level: "some",
      headline: nearby
        ? "No reports right here yet, but this is a known issue across Seattle."
        : "This is a known issue across Seattle.",
    };
  }
  // No city counts for this kind of issue: say only what the news search supports.
  if (news >= 1) {
    return {
      level: "some",
      headline: `Others may be dealing with this too. ${news} recent news ${news === 1 ? "story touches" : "stories touch"} on it.`,
    };
  }
  return {
    level: "first",
    headline: nearby
      ? "You may be the first to report this."
      : "We couldn't find others reporting this yet.",
  };
}

export async function buildSignal(input: {
  issueType: IssueType;
  category: string | null;
  mapQuery: string;
  topicQuery: string;
}): Promise<Signal> {
  const { issueType, category, mapQuery, topicQuery } = input;

  const [center, trend, mentions] = await Promise.all([
    geocode(mapQuery).catch(() => null),
    category ? citywideTrend(category).catch(() => null) : null,
    findMentions(topicQuery),
  ]);

  const near =
    category && center ? await nearbyReports(category, center).catch(() => null) : null;

  const nearby = near?.nearby ?? null;
  const citywide30 = trend?.citywide30 ?? null;

  return {
    ...summarize(nearby, citywide30, mentions),
    issueType,
    category,
    center,
    radiusMeters: RADIUS_METERS,
    nearby,
    recentNearby: near?.recentNearby ?? [],
    citywide30,
    weekly: trend?.weekly ?? [],
    mentions,
  };
}
