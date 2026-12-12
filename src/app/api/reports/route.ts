import type { Report } from "@/lib/report";
import { validateNewReport } from "@/lib/validate";

// STUB: returns no reports and does not persist. Replaced by the SQLite repository next.
export async function GET(request: Request): Promise<Response> {
  void request; // read for ?category= once persistence lands; also keeps this handler dynamic
  const reports: Report[] = [];
  return Response.json(reports);
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "body must be valid JSON" }, { status: 400 });
  }
  const result = validateNewReport(body);
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });

  const report: Report = {
    ...result.value,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    isDemo: false,
  };
  return Response.json(report, { status: 201 });
}
