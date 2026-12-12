import { test } from "node:test";
import assert from "node:assert/strict";
import { reportsSignature } from "./feed.ts";
import type { Report } from "./report.ts";

const r = (id: string, over: Partial<Report> = {}): Report => ({
  id,
  createdAt: "2026-12-12T00:00:00.000Z",
  category: "pothole",
  title: "t",
  description: "d",
  lat: 47.6,
  lng: -122.33,
  status: "open",
  isDemo: false,
  ...over,
});

test("identical report lists have the same signature", () => {
  assert.equal(reportsSignature([r("a"), r("b")]), reportsSignature([r("a"), r("b")]));
});

test("a new report changes the signature", () => {
  assert.notEqual(reportsSignature([r("a")]), reportsSignature([r("b"), r("a")]));
});

test("a status change on an existing report changes the signature", () => {
  assert.notEqual(
    reportsSignature([r("a")]),
    reportsSignature([r("a", { status: "reported", reportedTo: { name: "SDOT" } })]),
  );
});

test("an edited title changes the signature", () => {
  assert.notEqual(reportsSignature([r("a")]), reportsSignature([r("a", { title: "changed" })]));
});

test("empty list has a stable signature distinct from a non-empty one", () => {
  assert.equal(reportsSignature([]), reportsSignature([]));
  assert.notEqual(reportsSignature([]), reportsSignature([r("a")]));
});
