// Replaces all demo reports (isDemo=1) in data/reports.db with 60 deterministic ones. Real reports are kept.
import { DEFAULT_DB_PATH, openDb } from "../src/lib/db.ts";
import { deleteDemoReports, insertReport } from "../src/lib/reportsRepo.ts";
import { generateDemoReports } from "../src/lib/seed.ts";

const DEMO_COUNT = 60;
const DEMO_SEED = 20261212;

const db = openDb(DEFAULT_DB_PATH);
deleteDemoReports(db);
for (const { createdAt, ...report } of generateDemoReports(DEMO_COUNT, DEMO_SEED)) {
  insertReport(db, report, { isDemo: true, createdAt });
}
console.log(`Seeded ${DEMO_COUNT} demo reports into ${DEFAULT_DB_PATH}`);
