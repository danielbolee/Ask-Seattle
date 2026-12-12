# Map + Report Contract Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shared `Report` contract + reports API on SQLite + a persistent, filterable Seattle map seeded with demo data.

**Architecture:** One Next.js App Router app. `src/lib/` holds framework-free logic (contract, validation, repository, seed) tested with Node's built-in test runner. Route handlers wrap the repository. The map is a client-only component that polls the API.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, `node:sqlite` (Node 26), `leaflet@1.9.4`, `react-leaflet@5.0.0`, `@types/leaflet`, `node --test` (no test-runner dependency).

**Spec:** `docs/superpowers/specs/2026-12-12-who-do-i-tell-design.md`

## Global Constraints
- TypeScript strict; no `any`, `@ts-ignore`, or non-null `!`.
- Only new runtime deps: `leaflet`, `react-leaflet` (+ `@types/leaflet` dev). Everything else is create-next-app's own set.
- `src/lib/*` uses relative imports with `.ts` extensions (so `node --test` runs it directly); no `@/` alias inside `src/lib`.
- DB file `data/reports.db`, gitignored. Route handlers use `export const runtime = "nodejs"`.
- Seeded rows: `isDemo: true`. Rows created via `POST`: `isDemo: false`, set by the server, never by the client.
- Seattle bounds for seed + validation: lat 47.48–47.74, lng −122.46 to −122.22.

## Review Focus
1. POST with non-JSON or missing body → `400 { error }`, never a 500. (Task 1 test: `validateNewReport(null)` fails.)
2. Client-supplied `isDemo`/`id`/`createdAt` in POST body are ignored. (Task 2 test.)
3. Unknown `?category=` value → `400`, not an empty list that looks like "no reports". (Task 2 test via `parseCategory`.)
4. Map with zero reports (empty DB, all chips off) renders the map and "0 reports", no crash. (Task 4 manual check.)
5. Popup `sourceUrl` only rendered as a link when it is `http(s)`; anything else rendered as text. (Task 1 validation rejects non-http URLs.)

---

### Task 1: Scaffold + contract + validation + stub API, push for Daniel

**Files:**
- Create: Next.js app at repo root (`create-next-app`, TS, App Router, `src/`, ESLint, no Tailwind)
- Create: `src/lib/report.ts`, `src/lib/validate.ts`, `src/lib/validate.test.ts`
- Create: `src/app/api/reports/route.ts` (stub: GET `[]`, POST validates → 201 echo)
- Modify: `.gitignore` (+ `data/`, `.env*` except `.env.example`), `package.json` (`"test": "node --test src/lib/"`), add `.env.example`, `.node-version` (`26.13.1`)

**Interfaces:**
- Produces: `CATEGORIES`, `Category`, `Report`, `NewReport` exactly as in the spec.
- Produces: `validateNewReport(input: unknown): { ok: true; value: NewReport } | { ok: false; error: string }`

- [ ] Step 1: Scaffold; confirm `npm run build` passes on the blank app.
- [ ] Step 2: Write `validate.test.ts`: accepts a valid sidewalk report; rejects `null`, unknown category `"tree"`, missing `lat`, `lat: 91`, a point outside Seattle bounds, empty `title`, `reportedTo.sourceUrl: "javascript:alert(1)"`.
- [ ] Step 3: Run `npm test` → FAIL (module missing).
- [ ] Step 4: Implement `report.ts` + `validate.ts`.
- [ ] Step 5: `npm test` → PASS; `npx tsc --noEmit` and `npm run lint` clean.
- [ ] Step 6: Stub route; `curl -X POST` valid body → 201, `-d 'x'` → 400.
- [ ] Step 7: Commit `feat: scaffold Next.js app with shared Report contract`; push branch (approved).

### Task 2: SQLite repository + real API

**Files:**
- Create: `src/lib/db.ts`, `src/lib/reportsRepo.ts`, `src/lib/reportsRepo.test.ts`
- Modify: `src/app/api/reports/route.ts`

**Interfaces:**
- Produces: `openDb(path: string): DatabaseSync` (creates table if missing; `":memory:"` in tests); `getDb(): DatabaseSync` (singleton on `data/reports.db`).
- Produces: `insertReport(db, input: NewReport, opts: { isDemo: boolean; createdAt?: string }): Report`; `listReports(db, filter?: { category?: Category }): Report[]` (newest first); `parseCategory(v: string | null): Category | undefined | "invalid"`.
- Storage: one `reports` table, `reportedTo` as a JSON text column.

- [ ] Step 1: Tests: insert→list round-trips all fields incl. `reportedTo`; category filter; newest-first; `insertReport` ignores extra `isDemo`/`id` keys on input; `parseCategory("tree") === "invalid"`.
- [ ] Step 2: `npm test` → FAIL. Step 3: implement. Step 4: `npm test` → PASS, tsc + lint clean.
- [ ] Step 5: Wire route: GET filters (400 on invalid category); POST inserts with `isDemo: false`. curl check.
- [ ] Step 6: Commit `feat: persist reports in SQLite`.

### Task 3: Demo seed

**Files:** Create `src/lib/seed.ts`, `src/lib/seed.test.ts`, `scripts/seed.ts`; `package.json` `"seed": "node scripts/seed.ts"`.

**Interfaces:**
- Produces: `generateDemoReports(count: number, seed: number): Array<NewReport & { createdAt: string }>` (seeded PRNG, ~15 real neighborhood anchors with jitter, templated titles per category, dates within last 30 days of a fixed reference date).

- [ ] Step 1: Tests: same seed → identical output; 60 rows; all pass `validateNewReport`; all inside Seattle bounds; every category appears.
- [ ] Step 2: FAIL → implement → PASS.
- [ ] Step 3: `scripts/seed.ts` clears `isDemo=1` rows then inserts 60 with `isDemo: true` (idempotent). Run twice → `GET` returns 60.
- [ ] Step 4: Commit `feat: seed demo reports`.

### Task 4: Map UI

**Files:** Create `src/components/ReportsMap.tsx` (client, Leaflet), `src/components/MapShell.tsx` (client: chips, legend, polling, dynamic import of map), `src/lib/categoryStyle.ts` (label + color per category); modify `src/app/page.tsx`, `src/app/globals.css`.

**Interfaces:**
- Consumes: `GET /api/reports`, `Report`, `CATEGORIES`.
- Produces: `CATEGORY_STYLE: Record<Category, { label: string; color: string }>`; `relativeAge(iso: string, now: Date): string` (tested: "just now", "3 hours ago", "3 days ago").

- [ ] Step 1: Test + implement `relativeAge` in `categoryStyle.ts`.
- [ ] Step 2: `ReportsMap` via `next/dynamic({ ssr: false })`; `Marker` with a colored `divIcon` per report (not `CircleMarker`: SVG paths aren't keyboard-focusable; `Marker` is, with `title`/`alt` = report title); popup with title, category, description, age, "Reported to X" (link only for http(s)), "Demo data" badge.
- [ ] Step 3: `MapShell`: chips (`button` + `aria-pressed`), legend with labels, "N reports", 5 s polling with `AbortController` cleanup.
- [ ] Step 4: `npm run build`, tsc, lint, test clean. Run dev, screenshot via Playwright at desktop + 390px width; POST a report via curl and confirm it appears within 5 s; uncheck all chips → "0 reports".
- [ ] Step 5: Commit `feat: persistent filterable reports map`.

### Task 5: CI + README

**Files:** `.github/workflows/ci.yml` (one job: `npm ci`, lint, `tsc --noEmit`, test, build; Node from `.node-version`); `README.md` (setup, seed, run, test, API contract pointer).

- [ ] Step 1: Write both; run the same four commands locally → green.
- [ ] Step 2: Commit `chore: add CI and README`; ask before pushing.
