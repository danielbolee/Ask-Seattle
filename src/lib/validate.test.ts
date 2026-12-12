import { test } from "node:test";
import assert from "node:assert/strict";
import { validateNewReport } from "./validate.ts";

const valid = {
  category: "sidewalk",
  title: "Sidewalk closed, no detour",
  description: "Closed for 3 weeks at Pine & 10th with no detour signs.",
  lat: 47.6145,
  lng: -122.3194,
  address: "Pine St & 10th Ave, Seattle",
  status: "reported",
  reportedTo: {
    name: "SDOT Street Use",
    email: "SDOTPermits@seattle.gov",
    sourceUrl: "https://www.seattle.gov/transportation/permits-and-services",
  },
};

function without(obj: Record<string, unknown>, ...keys: string[]) {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));
}

function rejects(input: unknown): string {
  const r = validateNewReport(input);
  assert.equal(r.ok, false);
  return r.ok ? "" : r.error;
}

test("accepts a valid sidewalk report and returns it as NewReport", () => {
  const r = validateNewReport(valid);
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.value, valid);
});

test("accepts a minimal report without address or reportedTo", () => {
  const r = validateNewReport({ ...without(valid, "address", "reportedTo"), status: "open" });
  assert.equal(r.ok, true);
});

test("rejects null / non-object bodies", () => {
  rejects(null);
  rejects("x");
  rejects([]);
});

test("rejects an unknown category", () => {
  assert.match(rejects({ ...valid, category: "tree" }), /category/);
});

test("rejects missing lat", () => {
  assert.match(rejects(without(valid, "lat")), /lat/);
});

test("rejects lat out of range", () => {
  assert.match(rejects({ ...valid, lat: 91 }), /lat/);
});

test("rejects a point outside Seattle", () => {
  // Portland, OR
  assert.match(rejects({ ...valid, lat: 45.5152, lng: -122.6784 }), /downtown Seattle/);
});

test("rejects a Seattle point outside the downtown service area", () => {
  // Ballard, NW 65th St
  assert.match(rejects({ ...valid, lat: 47.6758, lng: -122.3866 }), /downtown Seattle/);
});

test("accepts points across the downtown neighborhoods", () => {
  const points: Array<[string, number, number]> = [
    ["Belltown", 47.6142, -122.346],
    ["South Lake Union", 47.626, -122.338],
    ["Pioneer Square", 47.6015, -122.3343],
    ["International District", 47.5985, -122.3247],
    ["Capitol Hill (Broadway & Pike)", 47.6145, -122.3208],
  ];
  for (const [name, lat, lng] of points) {
    const r = validateNewReport({ ...valid, lat, lng });
    assert.equal(r.ok, true, name);
  }
});

test("rejects an empty title", () => {
  assert.match(rejects({ ...valid, title: "   " }), /title/);
});

test("rejects an unknown status", () => {
  assert.match(rejects({ ...valid, status: "fixed" }), /status/);
});

test("rejects a non-http(s) sourceUrl", () => {
  const bad = { ...valid, reportedTo: { name: "x", sourceUrl: "javascript:alert(1)" } };
  assert.match(rejects(bad), /sourceUrl/);
});

test("rejects reportedTo without a name", () => {
  assert.match(rejects({ ...valid, reportedTo: { email: "a@b.c" } }), /reportedTo/);
});

test("drops client-supplied id / createdAt / isDemo from the value", () => {
  const r = validateNewReport({ ...valid, id: "x", createdAt: "2020-01-01", isDemo: true });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal("id" in r.value, false);
    assert.equal("createdAt" in r.value, false);
    assert.equal("isDemo" in r.value, false);
  }
});

test("rejects status 'reported' without reportedTo", () => {
  assert.match(rejects(without(valid, "reportedTo")), /reportedTo/);
});
