// Minimal Tavily Search client. Docs: https://docs.tavily.com/documentation/api-reference/endpoint/search

export const OFFICIAL_DOMAINS = [
  "seattle.gov",
  "kingcounty.gov",
  "wsdot.wa.gov",
  "soundtransit.org",
  "pse.com",
  "wa.gov",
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
