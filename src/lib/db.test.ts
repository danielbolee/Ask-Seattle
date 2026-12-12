import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "./db.ts";

// A file DB shared by the dev server and `npm run seed` must tolerate a concurrent writer
// instead of failing immediately with SQLITE_BUSY.
test("file databases use WAL and wait on locks instead of failing", () => {
  const dir = mkdtempSync(join(tmpdir(), "wdit-db-"));
  try {
    const db = openDb(join(dir, "reports.db"));
    const mode = db.prepare("PRAGMA journal_mode").get() as { journal_mode: string };
    const timeout = db.prepare("PRAGMA busy_timeout").get() as { timeout: number };
    assert.equal(mode.journal_mode, "wal");
    assert.ok(timeout.timeout >= 2000, `busy_timeout ${timeout.timeout}`);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
