// Minimal Tavily Search client. Docs: https://docs.tavily.com/documentation/api-reference/endpoint/search

export const OFFICIAL_DOMAINS = [
  "seattle.gov",
  "kingcounty.gov",
  "wsdot.wa.gov",
  "soundtransit.org",
  "pse.com",
  "wa.gov",
];

export type TavilyResult = {
  title: string;
  url: string;
  content: string;
  score: number;
};

export async function tavilySearch(query: string): Promise<TavilyResult[]> {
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
      include_domains: OFFICIAL_DOMAINS,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Tavily search failed (${res.status}): ${detail.slice(0, 200)}`);
  }

  const data = (await res.json()) as { results?: TavilyResult[] };
  return data.results ?? [];
}
