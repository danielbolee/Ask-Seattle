import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORY_STYLE, relativeAge } from "./categoryStyle.ts";
import { CATEGORIES } from "./report.ts";

const now = new Date("2026-12-12T20:00:00.000Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

test("relativeAge: under a minute is 'just now'", () => {
  assert.equal(relativeAge(ago(30_000), now), "just now");
});

test("relativeAge: minutes, singular and plural", () => {
  assert.equal(relativeAge(ago(1 * MIN), now), "1 minute ago");
  assert.equal(relativeAge(ago(45 * MIN), now), "45 minutes ago");
});

test("relativeAge: hours", () => {
  assert.equal(relativeAge(ago(1 * HOUR), now), "1 hour ago");
  assert.equal(relativeAge(ago(3 * HOUR), now), "3 hours ago");
});

test("relativeAge: days", () => {
  assert.equal(relativeAge(ago(1 * DAY), now), "1 day ago");
  assert.equal(relativeAge(ago(3 * DAY + 5 * HOUR), now), "3 days ago");
});

test("relativeAge: a timestamp slightly in the future reads as 'just now'", () => {
  assert.equal(relativeAge(new Date(now.getTime() + 5_000).toISOString(), now), "just now");
});

test("every category has a label and a hex color", () => {
  for (const c of CATEGORIES) {
    assert.ok(CATEGORY_STYLE[c].label.length > 0);
    assert.match(CATEGORY_STYLE[c].color, /^#[0-9A-F]{6}$/i);
  }
});
