import { getDb } from "@/lib/db";
import { addTally, isTallyKey } from "@/lib/tally";

// POST /api/tally with { key } → { count30 }: one more person says "this is happening to me too".
export async function POST(request: Request): Promise<Response> {
  let body: { key?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "body must be valid JSON" }, { status: 400 });
  }
  if (!isTallyKey(body.key)) return Response.json({ error: "unknown key" }, { status: 400 });
  return Response.json({ count30: addTally(getDb(), body.key) }, { status: 201 });
}
