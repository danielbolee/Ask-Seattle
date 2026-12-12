import type { DatabaseSync } from "node:sqlite";
import { type Category, type NewReport, type Report, type ReportedTo, isCategory } from "./report.ts";

type Row = {
  id: string;
  created_at: string;
  category: Category;
  title: string;
  description: string;
  lat: number;
  lng: number;
  address: string | null;
  status: Report["status"];
  reported_to: string | null;
  is_demo: number;
};

function toReport(row: Row): Report {
  const report: Report = {
    id: row.id,
    createdAt: row.created_at,
    category: row.category,
    title: row.title,
    description: row.description,
    lat: row.lat,
    lng: row.lng,
    status: row.status,
    isDemo: row.is_demo === 1,
  };
  if (row.address !== null) report.address = row.address;
  if (row.reported_to !== null) report.reportedTo = JSON.parse(row.reported_to) as ReportedTo;
  return report;
}

/** Inserts a validated report. Only NewReport fields are read from `input`; id/createdAt/isDemo come from the server. */
export function insertReport(
  db: DatabaseSync,
  input: NewReport,
  opts: { isDemo: boolean; createdAt?: string },
): Report {
  const report: Report = {
    id: crypto.randomUUID(),
    createdAt: opts.createdAt ?? new Date().toISOString(),
    category: input.category,
    title: input.title,
    description: input.description,
    lat: input.lat,
    lng: input.lng,
    status: input.status,
    isDemo: opts.isDemo,
  };
  if (input.address !== undefined) report.address = input.address;
  if (input.reportedTo !== undefined) report.reportedTo = input.reportedTo;

  db.prepare(
    `INSERT INTO reports (id, created_at, category, title, description, lat, lng, address, status, reported_to, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    report.id,
    report.createdAt,
    report.category,
    report.title,
    report.description,
    report.lat,
    report.lng,
    report.address ?? null,
    report.status,
    report.reportedTo ? JSON.stringify(report.reportedTo) : null,
    report.isDemo ? 1 : 0,
  );
  return report;
}

/** Newest first, optionally filtered by category. */
export function listReports(db: DatabaseSync, filter: { category?: Category } = {}): Report[] {
  const rows = filter.category
    ? db.prepare("SELECT * FROM reports WHERE category = ? ORDER BY created_at DESC").all(filter.category)
    : db.prepare("SELECT * FROM reports ORDER BY created_at DESC").all();
  return (rows as unknown as Row[]).map(toReport);
}

export function deleteDemoReports(db: DatabaseSync): void {
  db.prepare("DELETE FROM reports WHERE is_demo = 1").run();
}

/** Parses the ?category= query param. */
export function parseCategory(v: string | null): Category | undefined | "invalid" {
  if (v === null || v === "") return undefined;
  return isCategory(v) ? v : "invalid";
}
