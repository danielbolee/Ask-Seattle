# who-do-i-tell: design (hackathon, 2026-12-12)

## Intent
Seattle residents hit small infrastructure problems (sidewalk and road closures, outages, overcrowded
bus routes, potholes) and can't tell who to tell, whether others already reported it, or whether the right
people know. who-do-i-tell gives one place to describe a problem conversationally, see it on a shared map
with everyone else's reports, and get a ready-to-send message to the right contact. Tavily finds the
contact (cached per category); Claude handles the conversation and drafting.

## Goals (this hackathon, ~1 hour of build)
- Persistent map of current reports, filterable by category (William + Claude).
- Conversational submission that ends in a saved report and a drafted email (Daniel).
- Both halves meet at one `Report` type and one reports API.

## Non-goals
- Importing the city's real 311 data (decided: our own reports + seeded demo data only).
- Server-side email sending. Drafts open in the user's own mail client (`mailto:`), which avoids
  spam filtering and sending on someone's behalf.
- Accounts, auth, moderation, clustering, heatmaps, hosting.

## Anti-goals
- Demo data that could pass for real reports. Every seeded row has `isDemo: true` and the UI says so.
- A confidently wrong contact. Every contact carries its source URL.

## Approaches considered
| | Stack | Verdict |
|---|---|---|
| **A (chosen)** | Next.js + TS, SQLite via built-in `node:sqlite`, Leaflet + OSM tiles | One app, least setup risk, runs on one laptop |
| B | Same + hosted Supabase | True cross-machine realtime, but ~15 min setup and a vendor |
| C | Vite SPA + JSON | Fastest start, not really persistent; chat still needs a backend |

## Stack (decided)
- Next.js 16 (App Router) + React 19, TypeScript strict.
- SQLite through `node:sqlite` (Node 26, no dependency). DB file `data/reports.db`, gitignored.
- Map: `leaflet@1.9.4` + `react-leaflet@5.0.0` (+ `@types/leaflet`), OpenStreetMap tiles, no API key.

## Shared contract (`src/lib/report.ts`)
```ts
export const CATEGORIES = ["pothole", "sidewalk", "road_closure", "transit",
  "outage", "streetlight", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export type Report = {
  id: string;                 // uuid
  createdAt: string;          // ISO 8601
  category: Category;
  title: string;              // short, e.g. "Sidewalk closed, no detour"
  description: string;
  lat: number; lng: number;
  address?: string;
  status: "open" | "reported";
  reportedTo?: { name: string; email?: string; sourceUrl?: string };
  isDemo: boolean;
};

export type NewReport = Omit<Report, "id" | "createdAt" | "isDemo">;
```
API (Node runtime route handlers):
- `GET /api/reports?category=<Category>` → `Report[]`, newest first.
- `POST /api/reports` with a `NewReport` body → `201` + `Report`; `400` with `{ error }` on invalid input.
  Daniel's chat calls this once the user confirms.

## Map (William + Claude)
- Full-height Seattle map (center 47.6062, -122.3321), one pin per report, color by category, with a legend.
- Pin popup: title, category, description, age ("3 days ago"), "Reported to X" with source link, demo badge.
- Category filter chips (multi-select); "N reports" count.
- Polls `GET /api/reports` every 5 s so reports Daniel's flow submits appear without reload.
- Leaflet needs `window`, so the map component loads client-side only (`next/dynamic`, `ssr: false`).
- Seed script: ~60 deterministic demo reports spread across real Seattle neighborhoods, `isDemo: true`.
- Accessible: chips are buttons with `aria-pressed`, popups are keyboard-reachable, colors meet contrast and
  pins are also distinguished in the legend by label, not color alone.

## Tests (hackathon mode: core logic only)
- Report validation (good body accepted; bad category / missing coords / out-of-range lat rejected).
- Repository: insert then list, category filter, newest-first order (in-memory SQLite).
- Seed generator: deterministic, all `isDemo`, all inside Seattle's bounding box.

## Left to Daniel / later
- Chat UI, Claude prompt, Tavily contact lookup and cache, geocoding, email draft.
- Geocoding service choice (needed by the chat, not the map).
