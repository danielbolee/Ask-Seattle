// Minimal Tavily Search client. Docs: https://docs.tavily.com/documentation/api-reference/endpoint/search

// Sites the answer may rely on: government agencies first, plus a few established
// non-government bodies that handle business and neighbor disputes.
export const OFFICIAL_DOMAINS = [
  // City, county, state, transit, utilities
  "seattle.gov",
  "kingcounty.gov",
  "wsdot.wa.gov",
  "soundtransit.org",
  "pse.com",
  "wa.gov", // includes atg.wa.gov (consumer complaints), lni.wa.gov (contractors, wages)
  // Federal consumer protection
  "ftc.gov",
  "consumerfinance.gov",
  "usa.gov",
  // Non-government: mediation, legal help, business complaints
  "kcdrc.org", // Dispute Resolution Center of King County
  "washingtonlawhelp.org",
  "bbb.org",
];

// Neighborhood blogs and forums where residents talk about local problems.
// Reddit is not listed: Tavily returned no results for reddit.com when tested.
export const COMMUNITY_DOMAINS = [
  "westseattleblog.com",
  "capitolhillseattle.com",
  "myballard.com",
  "southseattleemerald.org",
  "theurbanist.org",
  "seattlebikeblog.com",
  "wallyhood.org",
  "queenannenews.com",
];

export type TavilyResult = {
  title: string;
  url: string;
  content: string;
  score: number;
  published_date?: string;
};

export type TavilyOptions = {
  include_domains?: string[];
  topic?: "general" | "news";
  time_range?: "day" | "week" | "month" | "year";
  max_results?: number;
};

export async function tavilySearch(
  query: string,
  options: TavilyOptions = { include_domains: OFFICIAL_DOMAINS },
): Promise<TavilyResult[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error("TAVILY_API_KEY is not set");

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query,
      search_depth: "basic",
      max_results: 5,
      ...options,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Tavily search failed (${res.status}): ${detail.slice(0, 200)}`);
  }

  const data = (await res.json()) as { results?: TavilyResult[] };
  return data.results ?? [];
}

// Public posts in local groups, the closest open substitute for Reddit (which blocks search).
export const SOCIAL_DOMAINS = ["facebook.com"];

// Review and complaint pages about businesses.
export const REVIEW_DOMAINS = ["yelp.com", "bbb.org", "angi.com", "trustpilot.com"];

// Tavily Extract: reads whole pages (as markdown, links included) instead of search snippets.
// Docs: https://docs.tavily.com/documentation/api-reference/endpoint/extract
// Returns url → page content. Pages that fail to extract are left out, not thrown.
export async function tavilyExtract(
  urls: string[],
  depth: "basic" | "advanced" = "basic",
): Promise<Map<string, string>> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error("TAVILY_API_KEY is not set");
  if (urls.length === 0) return new Map();

  const res = await fetch("https://api.tavily.com/extract", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ urls, extract_depth: depth, format: "markdown" }),
    signal: AbortSignal.timeout(depth === "advanced" ? 20000 : 10000),
  });
  if (!res.ok) throw new Error(`Tavily extract failed (${res.status})`);

  const data = (await res.json()) as { results?: { url: string; raw_content?: string }[] };
  const pages = new Map<string, string>();
  for (const page of data.results ?? []) {
    if (page.raw_content?.trim()) pages.set(page.url, page.raw_content);
  }
  return pages;
}
