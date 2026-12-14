# Ask Seattle

Describe a city problem, get the right agency and a ready-to-send report. Built with Claude + Tavily.

Seattle residents run into small infrastructure problems (closed sidewalks, outages, overcrowded buses,
potholes) and can't tell who to tell or whether anyone already has. This app puts every report on a shared
map, shows who it was reported to, and drafts the message to the right contact.

- `/` is the report flow: describe any problem (a pothole, a business that wronged you, a neighbor
  issue) in any language, see whether others are reporting it
  ("Is it just me?"), find who handles it, get a drafted report, and add it to the map.
- `/map` is the shared map of reports.
- `/planting-strip` looks up Seattle sidewalk/frontage records and screens a resident-confirmed
  onsite planting-strip width against SDOT's 6-foot raised-bed minimum. It does not approve a bed.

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
   The same structured call classifies proposed gardening in Seattle planting strips/right-of-way
   and extracts editable plant/structure prefills. A `gardening` event carries the gated intent;
   there is no additional model call or keyword-based relevance check.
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

## Planting-strip width screening

`GET /api/planting-strip?address=...` returns precise Seattle address/intersection candidates
for explicit confirmation. `GET /api/planting-strip?lat=...&lng=...` queries public
[Seattle Sidewalks](https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/Sidewalks_CDL/FeatureServer/0)
records within 70 meters (up to 60; truncation is disclosed). Residents choose and confirm the exact
frontage/side of street; a missing or ambiguous record is not silently matched to the nearest line.
The map also supports choosing a lookup point and manually identifying the frontage when data is missing.

The official layer metadata and
[city dictionary](https://data.seattle.gov/api/assets/05B912CC-7D54-4CF7-A4CC-81D7F66B673C?download=true)
do **not** establish `FILLERWID` units, special/unknown values, or precise measurement endpoints.
Geometry units (`esriFeet`) do not establish attribute units. Raw inventory values, including zero,
are never converted or used for eligibility. Variable sidewalk widths are not treated as minimum
planting-strip widths; polyline geometry is not used to calculate garden width or clear bed length.

Until semantics are verified, only a positive, explicitly confirmed onsite strip measurement at a
confirmed frontage with both sidewalk and curb produces a preliminary result: below 6 feet does not
meet the minimum; 6 feet or more is potentially width-eligible, never city approval. Unknowns stay
measurement-required. The page links to
[current SDOT guidance](https://www.seattle.gov/transportation/permits-and-services/permits/planting-in-the-right-of-way)
and lists the other setbacks, access, roots, utilities, permit, and 811 requirements.
Lookup failures are visible and do not prevent manual onsite screening. No API keys are needed;
locations go to ArcGIS and are not saved to the reports database.

## Inline gardening permit preparation

An explicit proposed planting-strip/public-right-of-way garden, raised bed, street tree or rain
garden can show an interactive builder inside the report answer. Private-yard gardens, maintenance
complaints, unrelated requests, ambiguous ownership, emergencies and business/neighbor disputes
do not activate it. The classifier is instructed to prefer false negatives; unit tests exercise its
structured schema and conservative decision contract with English, Spanish and Chinese fixtures,
not live-model accuracy.

The builder reuses `PlantingStripChecker` for location/frontage confirmation, raw unverified city
inventory and a resident-confirmed measured strip width. Residents then edit work-area dimensions,
plant species/quantities/mature heights/planting footprints and bed types/sizes/materials/placements.
They mark existing trees, driveways, intersections, hydrants and poles using onsite coordinates,
identify the property line and sidewalk width, and enter the north direction. Changing the site
or design invalidates the relevant review confirmations.

Checks cover mature plant heights (36 inches, or 30 near intersections/driveways), tree clearance,
the separate 18-inch curbside landing strip beside parking, the 6-foot raised-bed strip minimum,
18-inch bed height, 40-foot bed length, sidewalk/curb/utility and inter-bed clearances, creosote,
and 811. Marked features also drive geometric clearance/sightline checks. Tree/rain-garden and
nonstandard right-of-way projects remain specialist-review drafts rather than automatic eligibility.

The generated, scaled top-down site plan shows property line, sidewalk, strip, curb/street,
work area, plants, structures, setbacks, marked obstacles, north arrow and scale bar, with rule
conflicts flagged. It follows the layout conventions of SDOT's
[corner-frontage template](https://www.seattle.gov/documents/Departments/SDOT/Services/Permits/TemplatesAndChecklists/SitePlanCornerFrontageFormFill.pdf)
and [blank matrix](https://www.seattle.gov/documents/Departments/SDOT/PublicSpaceManagement/SitePlanMatrix_11x17_Fill.pdf).
It is labeled **resident measurements, not a survey**. A printable PNG and ready-to-paste summary
are generated locally in the browser; drafts are not persisted or sent to the City.

[SDOT's live page](https://www.seattle.gov/transportation/permits-and-services/permits/planting-in-the-right-of-way),
rechecked December 12, 2026, specifies **Create New > Permits-Street Use > Short Term Use >
Gardening/Planting** in the [Seattle Services Portal](https://cosaccela.seattle.gov/Portal/welcome.aspx),
with attachment Document Type **Site Plan**. The builder only prepares and hands off: residents
complete applicant/property details and additional portal requirements, review and file themselves.
It never automates the portal or claims a permit is filed or approved.

## Decisions

- Next.js 16 + TypeScript, SQLite through Node's built-in `node:sqlite` (no database dependency).
- Maps: MapLibre GL via react-map-gl, with OpenFreeMap's Liberty vector style (no API key). The reports
  map is locked to downtown Seattle; the planting-strip lookup retains its Seattle-wide coverage.
  Report pins use Lucide icons. Maps load client-only because MapLibre needs `window`.
  MapLibre 6 loads its tile worker from a separate file, so `predev`/`prebuild` copy it into `public/`
  (`scripts/copy-maplibre-worker.ts`; the copy is gitignored).
- `/map?report=<id>` opens the map on that report; "See it on the map" after saving a report links there.
- Map pins are our own reports plus seeded demo data. The city's 311 dataset is used only for the
  "Is it just me?" counts in the report flow, not for pins.
- Drafted emails open in the user's own mail client; the server never sends email.
- Design and plan: [`docs/superpowers/`](docs/superpowers/).
