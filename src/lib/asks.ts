// Signal for asks (requests for something new: a court, a crosswalk, a bus route).
// Nobody collects these centrally, so the evidence is petitions and city input pages,
// found with Tavily Search and read with Tavily Extract.

import { tavilyExtract, tavilySearch } from "./tavily";
import type { AskData } from "./schema";

const PETITION_DOMAINS = ["change.org", "actionnetwork.org", "ipetitions.com"];
const PETITION_PATH = /change\.org\/p\/|actionnetwork\.org\/petitions\/|ipetitions\.com\/(p|petition)\//;

// Signature counts as the petition sites print them. Goal lines ("Let's get to 50
// signatures") are deliberately not matched.
const SIGNATURE_PATTERNS = [
  /\*{0,2}([\d,]+)\*{0,2}\s+of\s+[\d,]+\s+signatures/i,
  /([\d,]+)\s+signatures\s+collected/i,
  /([\d,]+)\s+(?:people\s+)?have\s+signed/i,
  /([\d,]+)\s+verified\s+signatures/i,
];

export function readSignatures(text: string): number | null {
  for (const pattern of SIGNATURE_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      const n = Number(match[1].replace(/,/g, ""));
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function cleanTitle(title: string): string {
  return title
    .replace(/^Petition\s*·\s*/i, "")
    .replace(/\s*[-|·]\s*(Change\.org|Action Network|iPetitions|United States|Seattle, United States).*$/i, "")
    .trim();
}

export async function findAskSignal(topic: string, area: string): Promise<AskData> {
  const place = area && area.toLowerCase() !== "seattle" ? `${area} Seattle` : "Seattle";
  const [petitionResults, inputResults] = await Promise.all([
    tavilySearch(`${place} ${topic} petition`, {
      include_domains: PETITION_DOMAINS,
      max_results: 6,
    }).catch(() => []),
    // City pages asking residents for input on this topic in the last year.
    tavilySearch(`${topic} ${area} community input survey feedback`, {
      include_domains: ["seattle.gov", "engageseattleparks.com", "kingcounty.gov", "soundtransit.org"],
      time_range: "year",
      max_results: 4,
    }).catch(() => []),
  ]);

  const petitions = petitionResults
    .filter((r) => r.score >= 0.3 && PETITION_PATH.test(r.url))
    .slice(0, 3)
    .map((r) => ({
      title: cleanTitle(r.title),
      url: r.url.split("?")[0],
      signatures: readSignatures(r.content),
    }));

  // Open each petition to read its signature count. Slower "advanced" mode is needed:
  // the counts are rendered by script and missing from the basic extract.
  const missing = petitions.filter((p) => p.signatures === null).map((p) => p.url);
  if (missing.length > 0) {
    const pages = await tavilyExtract(missing, "advanced").catch(() => new Map<string, string>());
    for (const petition of petitions) {
      const page = pages.get(petition.url);
      if (page && petition.signatures === null) petition.signatures = readSignatures(page);
    }
  }

  return {
    topic,
    area,
    petitions,
    cityInput: inputResults
      .filter((r) => r.score >= 0.45)
      .slice(0, 2)
      .map((r) => ({ title: r.title, url: r.url, date: r.published_date })),
  };
}
