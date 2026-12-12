import {
  type NewReport,
  type ReportedTo,
  type Status,
  SERVICE_AREA,
  STATUSES,
  isCategory,
} from "./report.ts";

export type ValidationResult = { ok: true; value: NewReport } | { ok: false; error: string };

const fail = (error: string): ValidationResult => ({ ok: false, error });

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export function isHttpUrl(v: string): boolean {
  try {
    const { protocol } = new URL(v);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function isStatus(v: unknown): v is Status {
  return typeof v === "string" && (STATUSES as readonly string[]).includes(v);
}

function parseReportedTo(v: unknown): ReportedTo | string {
  if (!isRecord(v) || !nonEmptyString(v.name)) return "reportedTo.name is required";
  const out: ReportedTo = { name: v.name };
  if (v.email !== undefined) {
    if (!nonEmptyString(v.email)) return "reportedTo.email must be a string";
    out.email = v.email;
  }
  if (v.sourceUrl !== undefined) {
    if (typeof v.sourceUrl !== "string" || !isHttpUrl(v.sourceUrl)) {
      return "reportedTo.sourceUrl must be an http(s) URL";
    }
    out.sourceUrl = v.sourceUrl;
  }
  return out;
}

/** Validates a POST /api/reports body. Unknown keys (incl. id, createdAt, isDemo) are dropped. */
export function validateNewReport(input: unknown): ValidationResult {
  if (!isRecord(input)) return fail("body must be a JSON object");
  const { category, title, description, lat, lng, address, status, reportedTo } = input;

  if (!isCategory(category)) return fail("category is not a known category");
  if (!nonEmptyString(title)) return fail("title is required");
  if (typeof description !== "string") return fail("description must be a string");
  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    return fail("lat must be a number between -90 and 90");
  }
  if (typeof lng !== "number" || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return fail("lng must be a number between -180 and 180");
  }
  const b = SERVICE_AREA;
  if (lat < b.minLat || lat > b.maxLat || lng < b.minLng || lng > b.maxLng) {
    return fail(`This map covers ${b.name} only; that location is outside it.`);
  }
  if (!isStatus(status)) return fail("status must be 'open' or 'reported'");
  if (status === "reported" && reportedTo === undefined) {
    return fail("reportedTo is required when status is 'reported'");
  }

  const value: NewReport = { category, title: title.trim(), description, lat, lng, status };
  if (address !== undefined) {
    if (typeof address !== "string") return fail("address must be a string");
    value.address = address;
  }
  if (reportedTo !== undefined) {
    const parsed = parseReportedTo(reportedTo);
    if (typeof parsed === "string") return fail(parsed);
    value.reportedTo = parsed;
  }
  return { ok: true, value };
}
