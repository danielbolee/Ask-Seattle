import { test } from "node:test";
import assert from "node:assert/strict";
import { findFrontages, findStripLocations, parseFrontages, screenMeasuredWidth } from "./plantingStrip.ts";
import { GET } from "../app/api/planting-strip/route.ts";

const response = (data: unknown): typeof fetch => async () => Response.json(data);
const feature = (width: unknown, id = 1) => ({
  attributes: { OBJECTID: id, UNITDESC: "E PINE ST, N SIDE", SIDE: "N", FILLERWID: width },
  geometry: { paths: [[[-122.3194, 47.6145], [-122.3184, 47.6145]]] },
});

test("screens the six-foot threshold without rounding up", () => {
  assert.equal(screenMeasuredWidth("5.9999", true, true), "below-minimum");
  assert.equal(screenMeasuredWidth("6", true, true), "potentially-eligible");
  assert.equal(screenMeasuredWidth("6.25", true, true), "potentially-eligible");
});

test("requires a positive finite measurement and both confirmations", () => {
  for (const width of ["", " ", "not a width", "Infinity", "NaN", "0", "-1"]) {
    assert.equal(screenMeasuredWidth(width, true, true), "measurement-required");
  }
  assert.equal(screenMeasuredWidth("7", false, true), "measurement-required");
  assert.equal(screenMeasuredWidth("7", true, false), "measurement-required");
});

test("preserves raw unknown and special-looking city values without interpreting them", () => {
  const { frontages, truncated } = parseFrontages({
    features: [feature(null, 1), feature(0, 2), feature(72, 3), feature(250, 4)],
    exceededTransferLimit: true,
  });
  assert.deepEqual(frontages.map((f) => f.fillerWidth), [null, 0, 72, 250]);
  assert.deepEqual(frontages[0].paths[0][0], [47.6145, -122.3194]);
  assert.equal(truncated, true);
  assert.equal(screenMeasuredWidth("", true, false), "measurement-required");
});

test("keeps ambiguous frontages separate and does not default to a match", async () => {
  const lookup = await findFrontages(47.6145, -122.3194,
    response({ features: [feature(72, 1), feature(250, 2)] }));
  assert.deepEqual(lookup.frontages.map((f) => f.id), [1, 2]);
  assert.equal("selected" in lookup, false);
  assert.equal(screenMeasuredWidth("6", false, true), "measurement-required");
});

test("queries nearby polylines in meters with explicit WGS84 output, not computed garden dimensions", async () => {
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get("geometry"), "-122.3194,47.6145");
    assert.equal(url.searchParams.get("units"), "esriSRUnit_Meter");
    assert.equal(url.searchParams.get("outSR"), "4326");
    assert.equal(url.searchParams.get("distance"), "70");
    assert.equal(url.searchParams.get("resultRecordCount"), "60");
    assert.ok(!url.searchParams.get("outFields")?.includes("Shape__Length"));
    return Response.json({ features: [] });
  };
  assert.deepEqual(await findFrontages(47.6145, -122.3194, fetcher), { frontages: [], truncated: false });
});

test("retains Seattle-wide frontage lookup outside the downtown reports service area", async () => {
  const fetcher: typeof fetch = async (input) => {
    assert.equal(new URL(String(input)).searchParams.get("geometry"), "-122.3,47.7");
    return Response.json({ features: [] });
  };
  assert.deepEqual(await findFrontages(47.7, -122.3, fetcher), { frontages: [], truncated: false });
});

test("does not turn a failed or malformed city response into no records", async () => {
  await assert.rejects(findFrontages(47.6145, -122.3194, response({ error: { code: 400 } })), /city service/i);
  await assert.rejects(findFrontages(47.6145, -122.3194, response({})), /invalid frontage/);
  await assert.rejects(findFrontages(47.6145, -122.3194, async () => new Response("", { status: 503 })), /503/);
  await assert.rejects(findFrontages(47.6145, -122.3194, async () => { throw new Error("timeout"); }), /timeout/);
  assert.throws(() => parseFrontages({ features: [{ attributes: {} }] }), /invalid frontage/);
});

test("offers multiple precise addresses but excludes broad, low-confidence, and outside-Seattle matches", async () => {
  const candidate = (label: string, type = "PointAddress", score = 100, lat = 47.6145) => ({
    address: label, score, location: { x: -122.3194, y: lat }, attributes: { Addr_type: type },
  });
  const result = await findStripLocations("Pine and 10th", response({
    candidates: [
      candidate("First address"), candidate("Second address", "StreetInt"),
      candidate("Neighborhood", "Locality"), candidate("Uncertain", "StreetAddress", 70),
      candidate("Outside Seattle", "PointAddress", 100, 45.5),
    ],
  }));
  assert.deepEqual(result.map((location) => location.label), ["First address", "Second address"]);
  await assert.rejects(findStripLocations("Pine", response({})), /invalid data/);
});

test("API rejects missing, empty, nonfinite, and outside-Seattle locations before calling a service", async () => {
  for (const query of ["", "?lat=&lng=", "?lat=Infinity&lng=-122.3", "?lat=45.5&lng=-122.3", "?address=   "]) {
    assert.equal((await GET(new Request(`http://localhost/api/planting-strip${query}`))).status, 400);
  }
});

test("API returns explicit external-service failure rather than a successful empty lookup", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("service unavailable"); });
  t.mock.method(console, "error", () => {});
  const result = await GET(new Request("http://localhost/api/planting-strip?lat=47.6145&lng=-122.3194"));
  assert.equal(result.status, 502);
  assert.match((await result.json()).error, /No city width has been verified/);
});

test("API returns raw frontage inventory with no eligibility assertion", async (t) => {
  t.mock.method(globalThis, "fetch", response({ features: [feature(72)] }));
  const result = await GET(new Request("http://localhost/api/planting-strip?lat=47.6145&lng=-122.3194"));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("Cache-Control"), "no-store");
  const data = await result.json();
  assert.equal(data.frontages[0].fillerWidth, 72);
  assert.equal("eligibility" in data, false);
  assert.equal("widthFeet" in data.frontages[0], false);
});
