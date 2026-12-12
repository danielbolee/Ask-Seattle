// "Count me in" tallies: how many people using this app said the same kind of issue is
// happening to them. Deliberately stores no location, name or text, only the issue key,
// so neighbor and business issues can be counted without exposing anyone.

import type { DatabaseSync } from "node:sqlite";
import { BUSINESS_CATEGORIES, CITY_CATEGORIES, ISSUE_TYPES, NEIGHBOR_TOPICS } from "./schema.ts";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tallies (
  id          TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  key         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tallies_key ON tallies (key, created_at);
`;

const KNOWN_LABELS = new Set<string>([
  ...CITY_CATEGORIES,
  ...BUSINESS_CATEGORIES,
  ...NEIGHBOR_TOPICS,
  "other",
]);

// Asks are counted per thing and neighborhood: "ask:basketball courts @ south lake union".
const ASK_KEY = /^ask:[a-z0-9][a-z0-9 &'-]{1,59} @ [a-z0-9][a-z0-9 .'-]{1,39}$/;

export function askKey(topic: string, area: string): string | null {
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9 &'.-]+/g, " ").replace(/\s+/g, " ").trim();
  const key = `ask:${norm(topic)} @ ${norm(area || "seattle")}`;
  return ASK_KEY.test(key) ? key : null;
}

/** Keys look like "business:Contractors", "neighbor:Noise" or an ask key. */
export function isTallyKey(v: unknown): v is string {
  if (typeof v !== "string") return false;
  if (v.startsWith("ask:")) return ASK_KEY.test(v);
  const i = v.indexOf(":");
  if (i < 0) return false;
  return (
    (ISSUE_TYPES as readonly string[]).includes(v.slice(0, i)) && KNOWN_LABELS.has(v.slice(i + 1))
  );
}

function ensure(db: DatabaseSync) {
  db.exec(SCHEMA);
}

export function countTally(db: DatabaseSync, key: string, days = 30): number {
  ensure(db);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const row = db
    .prepare("SELECT count(*) AS n FROM tallies WHERE key = ? AND created_at > ?")
    .get(key, since) as { n: number };
  return row.n;
}

export function addTally(db: DatabaseSync, key: string): number {
  ensure(db);
  db.prepare("INSERT INTO tallies (id, created_at, key) VALUES (?, ?, ?)").run(
    crypto.randomUUID(),
    new Date().toISOString(),
    key,
  );
  return countTally(db, key);
}
