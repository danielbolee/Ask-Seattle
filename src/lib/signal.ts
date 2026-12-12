// "Is it just me?" signal: how many other people are reporting this problem.
// Combines Seattle's open Customer Service Requests data (the Find It, Fix It feed)
// with recent local news and neighborhood blog posts found through Tavily.

import { COMMUNITY_DOMAINS, REVIEW_DOMAINS, SOCIAL_DOMAINS, tavilySearch, type TavilyResult } from "./tavily";
import { businessComplaints } from "./official";
import { getDb } from "./db";
import { askKey, countTally } from "./tally";
import { findAskSignal } from "./asks";
import { councilFor } from "./council";
import type { AskData, IssueType, Mention, OfficialData, Signal, Tally } from "./schema";

const CITY_DATA = "https://data.seattle.gov/resource/5ngg-rpne.json";
const GEOCODER =
  "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates";
const SEATTLE_EXTENT = "-122.46,47.48,-122.22,47.74";
const RADIUS_METERS = 800; // about half a mile
const NEARBY_CAP = 200;
const OPEN_STATUSES = new Set(["New", "Open", "Reported", "Duplicate (Open)"]);
const DAY_MS = 24 * 60 * 60 * 1000;
const BROAD_CATEGORIES = new Set(["Parks and Recreation Maintenance", "Business Related Complaint"]);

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

async function findMentions(
  topicQuery: string,
  issueType: IssueType,
  businessName: string,
): Promise<Mention[]> {
  if (!topicQuery.trim()) return [];
  const [news, community, social, reviews] = await Promise.all([
    tavilySearch(topicQuery, { topic: "news", time_range: "month", max_results: 4 }).catch(
      () => [],
    ),
    tavilySearch(`${topicQuery} neighbors`, {
      include_domains: COMMUNITY_DOMAINS,
      time_range: "year",
      max_results: 3,
    }).catch(() => []),
    // Public posts in neighborhood groups. Searched by topic only, never by the resident's address.
    tavilySearch(topicQuery, { include_domains: SOCIAL_DOMAINS, max_results: 3 }).catch(() => []),
    // Review and complaint pages, only for a business the resident named. Without a name the
    // search returns unrelated local businesses, which would wrongly imply complaints about them.
    issueType === "business" && businessName.trim().length >= 3
      ? tavilySearch(`${businessName} Seattle complaints reviews`, {
          include_domains: REVIEW_DOMAINS,
          max_results: 3,
        }).catch(() => [])
      : [],
  ]);
  // Tavily scores each result 0-1 for relevance. Below these, results were off-topic in testing.
  const relevant = (results: TavilyResult[], min: number) => results.filter((r) => r.score >= min);
  // Only actual posts count as "public posts": not pages, profiles or Facebook's answer pages.
  const isPost = (r: TavilyResult) => /\/(posts|videos)\//.test(r.url);
  const seen = new Set<string>();
  const mentions: Mention[] = [];
  for (const m of [
    ...relevant(news, 0.5).map((r) => toMention(r, "news")),
    ...relevant(community, 0.3).map((r) => toMention(r, "community")),
    ...relevant(social, 0.5).filter(isPost).map((r) => toMention(r, "social")),
    ...relevant(reviews, 0.3).map((r) => toMention(r, "reviews")),
  ]) {
    const key = m.title.toLowerCase().slice(0, 60);
    if (isHomepage(m.url)) continue; // a site's front page is not a post about this problem
    if (seen.has(key) || seen.has(m.url)) continue;
    seen.add(key);
    seen.add(m.url);
    mentions.push(m);
  }
  return mentions.slice(0, 9);
}

function summarize(
  nearby: Signal["nearby"],
  citywide30: number | null,
  mentions: Mention[],
  official: OfficialData | null,
  category: string | null,
  ask: AskData | null,
  tallyCount: number,
): Pick<Signal, "level" | "headline"> {
  // Asks: petitions and this site's own count are the only real measures.
  if (ask) {
    const signed = ask.petitions.filter((p) => p.signatures !== null);
    const top = signed.sort((a, b) => (b.signatures ?? 0) - (a.signatures ?? 0))[0];
    if (top?.signatures) {
      return {
        level: top.signatures >= 100 ? "widespread" : "some",
        headline: `You're not the only one asking. A related petition has ${top.signatures.toLocaleString()} signatures.`,
      };
    }
    if (ask.petitions.length > 0) {
      return {
        level: "some",
        headline: `Others are asking too. We found ${ask.petitions.length} related ${ask.petitions.length === 1 ? "petition" : "petitions"}.`,
      };
    }
    if (tallyCount > 0) {
      return {
        level: "some",
        headline: `${tallyCount} ${tallyCount === 1 ? "person" : "people"} on this site asked for this in the last 30 days.`,
      };
    }
    if (ask.cityInput.length > 0) {
      return { level: "some", headline: "No petition yet, but the city has asked residents about this." };
    }
    return {
      level: "first",
      headline: "No one has organized around this yet. You could be the first.",
    };
  }
  // Name the city category in the headline so the count can't be read as something narrower.
  const kind = category ? `“${category}”` : "similar";
  const near = nearby?.count ?? 0;
  const news = mentions.filter((m) => m.kind === "news").length;
  const nearText = nearby?.capped ? `${near}+` : String(near);

  // Catch-all categories cover many unrelated problems, so their counts are context, not
  // evidence that others have this exact problem.
  if (category && BROAD_CATEGORIES.has(category) && near >= 1) {
    return {
      level: "some",
      headline: `${nearText} ${kind} ${near === 1 ? "report" : "reports"} of all kinds near here in the last 30 days. The city doesn't break these down further.`,
    };
  }
  if (near >= 5 || (near >= 2 && news >= 2)) {
    return {
      level: "widespread",
      headline: `It's not just you. ${nearText} ${kind} reports near here in the last 30 days.`,
    };
  }
  if (near >= 1) {
    return {
      level: "some",
      headline: `A few others have noticed. ${nearText} ${kind} ${near === 1 ? "report" : "reports"} near here in the last 30 days.`,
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
  // Business issues: counts from the state Attorney General's complaint records.
  if (official?.namedCount) {
    const n = official.namedCount;
    return {
      level: n >= 5 ? "widespread" : "some",
      headline: `${n >= 5 ? "It's not just you." : "Others have complained too."} ${n.toLocaleString()} ${n === 1 ? "complaint" : "complaints"} matching “${official.businessName}” went to the state Attorney General in the last 12 months.`,
    };
  }
  if (official?.categoryCount) {
    return {
      level: "some",
      headline: `You're not alone. ${official.categoryCount.toLocaleString()} “${official.category}” complaints went to the state Attorney General in the last 12 months.`,
    };
  }
  // No official counts for this kind of issue: say only what the news search supports.
  if (news >= 2) {
    return {
      level: "some",
      headline: `Others may be dealing with this too. ${news} recent news stories touch on it.`,
    };
  }
  if ((citywide30 ?? 0) >= 10) {
    return {
      level: "some",
      headline: `Others are reporting this. ${citywide30} ${kind} reports to the city in the last 30 days.`,
    };
  }
  const posts = mentions.length - news;
  if (posts >= 2) {
    return { level: "some", headline: `Others have run into this. We found ${posts} public posts about it.` };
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
  businessCategory: string | null;
  businessName: string;
  neighborTopic: string | null;
  askTopic: string;
  askArea: string;
}): Promise<Signal> {
  const { issueType, category, mapQuery, topicQuery, businessCategory, businessName } = input;

  const isAsk = issueType === "ask" && input.askTopic.trim().length > 1;
  const [center, trend, mentions, official, ask] = await Promise.all([
    geocode(mapQuery).catch(() => null),
    category ? citywideTrend(category).catch(() => null) : null,
    findMentions(topicQuery, issueType, businessName),
    issueType === "business"
      ? businessComplaints(businessCategory, businessName).catch(() => null)
      : null,
    isAsk ? findAskSignal(input.askTopic.trim(), input.askArea.trim()).catch(() => null) : null,
  ]);

  // Reports from people using this app, keyed by kind of issue only (no location or text).
  const label =
    category ??
    (issueType === "business" ? businessCategory : null) ??
    (issueType === "neighbor" ? input.neighborTopic : null) ??
    "other";
  let tally: Tally | null = null;
  try {
    const ak = isAsk ? askKey(input.askTopic, input.askArea) : null;
    const key = ak ?? `${issueType === "ask" ? "other" : issueType}:${label}`;
    const shown = ak ? [input.askTopic.trim(), input.askArea.trim()].filter(Boolean).join(", ") : label;
    tally = { key, label: shown, count30: countTally(getDb(), key) };
  } catch {
    tally = null;
  }

  const [near, council] = await Promise.all([
    category && center ? nearbyReports(category, center).catch(() => null) : null,
    center && (issueType === "public" || issueType === "ask")
      ? councilFor(center).catch(() => null)
      : null,
  ]);

  const nearby = near?.nearby ?? null;
  const citywide30 = trend?.citywide30 ?? null;

  return {
    ...summarize(nearby, citywide30, mentions, official, category, ask, tally?.count30 ?? 0),
    issueType,
    category,
    center,
    radiusMeters: RADIUS_METERS,
    nearby,
    recentNearby: near?.recentNearby ?? [],
    citywide30,
    weekly: trend?.weekly ?? [],
    mentions,
    official,
    ask,
    council,
    tally,
  };
}
