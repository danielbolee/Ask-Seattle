import type { Report } from "./report.ts";

/**
 * Cheap change detector for the polled report list: if the signature is unchanged,
 * the map skips re-rendering. Reports are small, so serializing them is fine at demo scale.
 */
export function reportsSignature(reports: readonly Report[]): string {
  return JSON.stringify(reports);
}
