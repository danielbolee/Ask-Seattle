# who-do-i-tell

Describe a city problem, get the right agency and a ready-to-send report. Built with Claude + Tavily.

Seattle residents run into small infrastructure problems (closed sidewalks, outages, overcrowded buses,
potholes) and can't tell who to tell or whether anyone already has. This app puts every report on a shared
map, shows who it was reported to, and (in progress) drafts the message to the right contact.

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
npx tsc --noEmit
npm test               # node --test, no extra test runner
npm run build
```

CI runs the same four on every pull request.

## Reports API

The shared contract lives in [`src/lib/report.ts`](src/lib/report.ts).

- `GET /api/reports?category=<category>` returns `Report[]`, newest first. Unknown category → `400`.
- `POST /api/reports` with a `NewReport` body (`category, title, description, lat, lng, status,
  address?, reportedTo?`) returns `201` with the saved `Report`, or `400 { error }`. Locations must be
  inside Seattle; `reportedTo.sourceUrl` must be http(s); `status: "reported"` requires `reportedTo`. The server sets `id`, `createdAt` and
  `isDemo: false`.

Categories: `pothole`, `sidewalk`, `road_closure`, `transit`, `outage`, `streetlight`, `other`.

## Decisions

- Next.js 16 + TypeScript, SQLite through Node's built-in `node:sqlite` (no database dependency).
- Map: Leaflet + react-leaflet with OpenStreetMap tiles (no API key). The map loads client-only because
  Leaflet needs `window`.
- Map data is our own reports plus seeded demo data, not the city's 311 dataset.
- Drafted emails open in the user's own mail client; the server never sends email.
- Design and plan: [`docs/superpowers/`](docs/superpowers/).
