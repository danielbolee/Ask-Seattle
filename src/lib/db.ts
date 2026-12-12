import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS reports (
  id           TEXT PRIMARY KEY,
  created_at   TEXT NOT NULL,
  category     TEXT NOT NULL,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL,
  lat          REAL NOT NULL,
  lng          REAL NOT NULL,
  address      TEXT,
  status       TEXT NOT NULL,
  reported_to  TEXT,            -- JSON of ReportedTo
  is_demo      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_created_at ON reports (created_at DESC);
`;

/** Opens (creating if needed) a reports database. Use ":memory:" in tests. */
export function openDb(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  // The dev server and `npm run seed` share the file: WAL lets reads continue during a write,
  // and the timeout makes a second writer wait rather than fail with SQLITE_BUSY.
  const db = new DatabaseSync(path, { timeout: 2000 });
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec(SCHEMA);
  return db;
}

export const DEFAULT_DB_PATH = join(process.cwd(), "data", "reports.db");

let shared: DatabaseSync | undefined;

/** Process-wide connection to data/reports.db (used by route handlers). */
export function getDb(): DatabaseSync {
  shared ??= openDb(DEFAULT_DB_PATH);
  return shared;
}
