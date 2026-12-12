import { test } from "node:test";
import assert from "node:assert/strict";
import { generateDemoReports } from "./seed.ts";
import { validateNewReport } from "./validate.ts";
import { CATEGORIES, SERVICE_AREA } from "./report.ts";

test("same seed gives identical output", () => {
  assert.deepEqual(generateDemoReports(60, 42), generateDemoReports(60, 42));
});

test("different seeds give different output", () => {
  assert.notDeepEqual(generateDemoReports(60, 1), generateDemoReports(60, 2));
});

test("returns the requested count", () => {
  assert.equal(generateDemoReports(60, 42).length, 60);
});

test("every row passes the POST validator", () => {
  for (const r of generateDemoReports(60, 42)) {
    const { createdAt: _c, ...body } = r;
    void _c;
    const result = validateNewReport(body);
    assert.equal(result.ok, true, result.ok ? "" : `${r.title}: ${result.error}`);
  }
});

test("every row is inside the downtown service area", () => {
  const b = SERVICE_AREA;
  for (const r of generateDemoReports(60, 42)) {
    assert.ok(r.lat >= b.minLat && r.lat <= b.maxLat, `lat ${r.lat}`);
    assert.ok(r.lng >= b.minLng && r.lng <= b.maxLng, `lng ${r.lng}`);
  }
});

test("every category appears", () => {
  const seen = new Set(generateDemoReports(60, 42).map((r) => r.category));
  for (const c of CATEGORIES) assert.ok(seen.has(c), `missing ${c}`);
});

test("createdAt is within the 30 days before the reference date", () => {
  const ref = Date.parse("2026-12-12T20:00:00.000Z");
  for (const r of generateDemoReports(60, 42)) {
    const t = Date.parse(r.createdAt);
    assert.ok(t <= ref && t >= ref - 30 * 86_400_000, r.createdAt);
  }
});
