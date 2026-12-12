import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "./db.ts";
import { insertReport, listReports, parseCategory } from "./reportsRepo.ts";
import type { NewReport } from "./report.ts";

const base: NewReport = {
  category: "sidewalk",
  title: "Sidewalk closed",
  description: "No detour",
  lat: 47.6145,
  lng: -122.3194,
  status: "open",
};

test("insert then list round-trips every field, including reportedTo", () => {
  const db = openDb(":memory:");
  const input: NewReport = {
    ...base,
    address: "Pine & 10th",
    status: "reported",
    reportedTo: { name: "SDOT", email: "a@seattle.gov", sourceUrl: "https://seattle.gov/x" },
  };
  const saved = insertReport(db, input, { isDemo: false });
  assert.match(saved.id, /^[0-9a-f-]{36}$/);
  assert.equal(saved.isDemo, false);
  const [listed] = listReports(db);
  assert.deepEqual(listed, saved);
  assert.deepEqual(listed.reportedTo, input.reportedTo);
  assert.equal(listed.address, "Pine & 10th");
});

test("optional fields are absent (not null) when not provided", () => {
  const db = openDb(":memory:");
  insertReport(db, base, { isDemo: true });
  const [r] = listReports(db);
  assert.equal("address" in r, false);
  assert.equal("reportedTo" in r, false);
  assert.equal(r.isDemo, true);
});

test("filters by category", () => {
  const db = openDb(":memory:");
  insertReport(db, base, { isDemo: false });
  insertReport(db, { ...base, category: "outage" }, { isDemo: false });
  const outages = listReports(db, { category: "outage" });
  assert.equal(outages.length, 1);
  assert.equal(outages[0].category, "outage");
});

test("lists newest first", () => {
  const db = openDb(":memory:");
  insertReport(db, { ...base, title: "old" }, { isDemo: true, createdAt: "2026-11-01T00:00:00.000Z" });
  insertReport(db, { ...base, title: "new" }, { isDemo: true, createdAt: "2026-12-01T00:00:00.000Z" });
  assert.deepEqual(listReports(db).map((r) => r.title), ["new", "old"]);
});

test("ignores id / createdAt / isDemo smuggled in on the input object", () => {
  const db = openDb(":memory:");
  const smuggled = { ...base, id: "evil", createdAt: "1999-01-01T00:00:00.000Z", isDemo: true };
  const saved = insertReport(db, smuggled, { isDemo: false });
  assert.notEqual(saved.id, "evil");
  assert.equal(saved.isDemo, false);
  assert.notEqual(saved.createdAt, "1999-01-01T00:00:00.000Z");
});

test("deleteDemoReports removes only demo rows", async () => {
  const { deleteDemoReports } = await import("./reportsRepo.ts");
  const db = openDb(":memory:");
  insertReport(db, base, { isDemo: true });
  insertReport(db, base, { isDemo: false });
  deleteDemoReports(db);
  const left = listReports(db);
  assert.equal(left.length, 1);
  assert.equal(left[0].isDemo, false);
});

test("parseCategory: null → undefined, known → category, unknown → invalid", () => {
  assert.equal(parseCategory(null), undefined);
  assert.equal(parseCategory("transit"), "transit");
  assert.equal(parseCategory("tree"), "invalid");
});
