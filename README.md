# Who do I ask?

Describe a city problem, get the right agency and a ready-to-send report. Built with Claude + Tavily.

Seattle residents run into small infrastructure problems (closed sidewalks, outages, overcrowded buses,
potholes) and can't tell who to tell or whether anyone already has. This app puts every report on a shared
map, shows who it was reported to, and drafts the message to the right contact.

- `/` is the report flow: describe any problem (a pothole, a business that wronged you, a neighbor
  issue) in any language, see whether others are reporting it
  ("Is it just me?"), find who handles it, get a drafted report, and add it to the map.
- `/map` is the shared map of reports.

## Setup

Requires Node 26 (see `.node-version`).

```bash
npm install
cp .env.example .env   # add TAVILY_API_KEY and ANTHROPIC_API_KEY (used by the chat flow)
npm run seed           # 60 demo reports into data/reports.db (marked isDemo; safe to re-run)
npm run dev            # http://localhost:3000
```

## Checks

```bash
npm run lint
npx next typegen && npx tsc --noEmit
npm test               # node --test, no extra test runner
npm run build
```

CI runs the same four on every pull request.

## Reports API

The shared contract lives in [`src/lib/report.ts`](src/lib/report.ts).

- `GET /api/reports?category=<category>` returns `Report[]`, newest first. Unknown category → `400`.
- `POST /api/reports` with a `NewReport` body (`category, title, description, lat, lng, status,
  address?, reportedTo?`) returns `201` with the saved `Report`, or `400 { error }`. Locations must be
  inside the downtown Seattle service area (`SERVICE_AREA` in `src/lib/report.ts`); `reportedTo.sourceUrl` must be http(s); `status: "reported"` requires `reportedTo`. The server sets `id`, `createdAt` and
  `isDemo: false`.

Categories: `pothole`, `sidewalk`, `road_closure`, `transit`, `outage`, `streetlight`, `other`.

## Report flow

`POST /api/route-report` with `{ problem, location }` streams one JSON event per line:

1. Claude Haiku plans two English search queries and picks a city category, a news topic and a
   geocoder-friendly location ([`src/lib/schema.ts`](src/lib/schema.ts)).
2. Tavily Search finds pages on official domains only, then Tavily Extract reads the top three in
   full so direct report-form links reach the answer ([`src/lib/tavily.ts`](src/lib/tavily.ts)).
3. In parallel, [`src/lib/signal.ts`](src/lib/signal.ts) builds the "Is it just me?" signal: similar
   requests within half a mile and an eight-week citywide trend from Seattle's open Customer Service
   Requests data (the Find It, Fix It feed, read-only), plus recent news and neighborhood blog posts
   through Tavily. Reddit is not included: Tavily returned no results for it.
4. Claude Opus writes the agency, reporting channels and a draft report from the official pages only.

The page then offers to save the report through `POST /api/reports`, so it appears on `/map`.
Neighbor issues are never saved to the public map, to avoid pinning a private person's address on
one side's word.

The "Is it just me?" panel draws on four sources: the city's service request data, Washington
Attorney General consumer complaints and King County restaurant inspections for business issues
(`src/lib/official.ts`), public posts and review pages found with Tavily, and an anonymous
"Me too" count kept by this app (`src/lib/tally.ts`, `POST /api/tally`), which stores only the
kind of issue: no location, name or text.

Asks (requests for something new, such as a crosswalk or more courts) have no central data, so
`src/lib/asks.ts` searches petition sites with Tavily, reads signature counts from the petition
pages with Tavily Extract, looks for city pages asking for input, and counts "I want this too"
per ask and neighborhood.

Beyond government sites, the search also covers a few established bodies for business and neighbor
disputes (state Attorney General consumer protection, Labor & Industries, FTC, CFPB, the Dispute
Resolution Center of King County, WashingtonLawHelp, BBB). The list is in `src/lib/tavily.ts`.

## Decisions

- Next.js 16 + TypeScript, SQLite through Node's built-in `node:sqlite` (no database dependency).
- Map: MapLibre GL via react-map-gl, with OpenFreeMap's Liberty vector style (no API key), locked to
  downtown Seattle. Pins use Lucide icons. The map loads client-only because MapLibre needs `window`.
  MapLibre 6 loads its tile worker from a separate file, so `predev`/`prebuild` copy it into `public/`
  (`scripts/copy-maplibre-worker.ts`; the copy is gitignored).
- `/map?report=<id>` opens the map on that report; "See it on the map" after saving a report links there.
- Map pins are our own reports plus seeded demo data. The city's 311 dataset is used only for the
  "Is it just me?" counts in the report flow, not for pins.
- Drafted emails open in the user's own mail client; the server never sends email.
- Design and plan: [`docs/superpowers/`](docs/superpowers/).
