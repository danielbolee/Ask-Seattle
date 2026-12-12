import { getDb } from "@/lib/db";
import { insertReport, listReports, parseCategory } from "@/lib/reportsRepo";
import { validateNewReport } from "@/lib/validate";

// GET /api/reports?category=<Category> → Report[] (newest first)
export async function GET(request: Request): Promise<Response> {
  const category = parseCategory(new URL(request.url).searchParams.get("category"));
  if (category === "invalid") {
    return Response.json({ error: "unknown category" }, { status: 400 });
  }
  return Response.json(listReports(getDb(), { category }));
}

// POST /api/reports with a NewReport body → 201 Report | 400 { error }
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "body must be valid JSON" }, { status: 400 });
  }
  const result = validateNewReport(body);
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });

  const report = insertReport(getDb(), result.value, { isDemo: false });
  return Response.json(report, { status: 201 });
}
