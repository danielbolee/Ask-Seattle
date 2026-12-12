// Official complaint records for issues the city's Find It, Fix It data doesn't cover.
// - Washington Attorney General consumer complaints (data.wa.gov, dataset gpri-47xz)
// - King County food establishment inspections (data.kingcounty.gov, dataset r878-4sxa)
// Both are open data, updated daily. Each record is something a person or inspector filed.

import type { OfficialData } from "./schema";

const AG_DATA = "https://data.wa.gov/resource/gpri-47xz.json";
const FOOD_DATA = "https://data.kingcounty.gov/resource/r878-4sxa.json";
const DAY_MS = 24 * 60 * 60 * 1000;

function since(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 19);
}

function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

// Matches on the distinctive part of a name: "Dick's Drive-In" → %DICK'S DRIVE%IN%
function likePattern(name: string): string {
  const cleaned = name
    .toUpperCase()
    .replace(/\b(LLC|INC|CORP|CO|LTD|THE)\b\.?/g, " ")
    .replace(/[^A-Z0-9' ]+/g, " ")
    .trim()
    .replace(/\s+/g, "%");
  return `%${cleaned}%`;
}

async function query<T>(base: string, params: Record<string, string>): Promise<T[]> {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Open data request failed (${res.status})`);
  return (await res.json()) as T[];
}

async function count(base: string, where: string): Promise<number> {
  const rows = await query<{ n: string }>(base, { $select: "count(*) as n", $where: where });
  return Number(rows[0]?.n) || 0;
}

async function restaurantInspections(name: string): Promise<OfficialData["rows"]> {
  const rows = await query<{
    name: string;
    address: string;
    inspection_date: string;
    inspection_result?: string;
    inspection_score?: string;
  }>(FOOD_DATA, {
    $select: "name,address,inspection_date,inspection_result,inspection_score",
    $where: `upper(name) like ${quote(likePattern(name))} AND city='SEATTLE' AND inspection_date IS NOT NULL`,
    $group: "name,address,inspection_date,inspection_result,inspection_score",
    $order: "inspection_date DESC",
    $limit: "4",
  });
  return rows.map((r) => ({
    text: `${r.name}, ${r.address}`,
    date: r.inspection_date,
    status: `${r.inspection_result ?? "Inspected"} · ${Number(r.inspection_score) || 0} violation pts`,
  }));
}

export async function businessComplaints(
  category: string | null,
  businessName: string,
): Promise<OfficialData | null> {
  const year = `openeddate > '${since(365)}'`;
  const named = businessName.trim().length >= 3 ? businessName.trim() : "";
  const isRestaurant = category === "Restaurants and Bars";
  if (!category && !named) return null;

  const cat = category ? `businesscategory=${quote(category)}` : null;
  const [statewide, seattle, monthly, namedCount, inspections] = await Promise.all([
    cat ? count(AG_DATA, `${cat} AND ${year}`).catch(() => null) : null,
    cat ? count(AG_DATA, `${cat} AND upper(businesscity)='SEATTLE' AND ${year}`).catch(() => null) : null,
    cat
      ? query<{ month: string; n: string }>(AG_DATA, {
          $select: "date_trunc_ym(openeddate) as month, count(*) as n",
          $where: `${cat} AND ${year}`,
          $group: "month",
          $order: "month",
          $limit: "14",
        }).catch(() => [])
      : [],
    named
      ? count(AG_DATA, `upper(business) like ${quote(likePattern(named))} AND ${year}`).catch(() => null)
      : null,
    named && isRestaurant ? restaurantInspections(named).catch(() => []) : [],
  ]);

  const stats: OfficialData["stats"] = [];
  if (namedCount !== null) {
    stats.push({ value: namedCount.toLocaleString(), label: `complaints matching “${named}”, 12 months` });
  }
  if (seattle !== null) {
    stats.push({ value: seattle.toLocaleString(), label: "against Seattle-based businesses, 12 months" });
  }
  if (statewide !== null) {
    stats.push({ value: statewide.toLocaleString(), label: "statewide in this category, 12 months" });
  }
  if (stats.length === 0 && inspections.length === 0) return null;

  return {
    category,
    businessName: named,
    namedCount,
    categoryCount: statewide,
    stats,
    trend: monthly.slice(-12).map((m) => ({
      label: new Date(m.month).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
      count: Number(m.n) || 0,
    })),
    trendCaption: category ? `“${category}” complaints to the Attorney General per month, statewide` : "",
    rows: inspections,
    rowsCaption: inspections.length ? "Recent health inspections (Public Health – Seattle & King County)" : "",
    source: `Consumer complaints filed with the Washington Attorney General, live from data.wa.gov. A complaint is one person's account, not a finding against the business.${named ? " Name matches are approximate." : ""}`,
  };
}
