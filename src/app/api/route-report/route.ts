import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { tavilyExtract, tavilySearch, type TavilyResult } from "@/lib/tavily";
import { buildSignal } from "@/lib/signal";
import { AnswerSchema, PlanSchema, type Source, type StreamEvent } from "@/lib/schema";
import { GARDENING_PLAN_INSTRUCTIONS, gardeningIntentForPlan } from "@/lib/gardeningIntent";

export const maxDuration = 60;

const PLAN_SYSTEM = `You help Seattle residents work out who to tell about any kind of problem: public infrastructure, a business (store, landlord, contractor, employer), a neighbor, or anything else.
Given a resident's description (in any language) and an optional location, write two short English web search queries that will find (1) which agency or organization has authority over this kind of issue in Seattle or Washington State and (2) the current way to file a complaint or get help. Name the place ("Seattle" or "Washington State") in each query. If the location suggests a state highway, county road, or transit property, reflect that in a query. For business issues think of consumer protection, licensing, labor standards, public health and housing regulators; for neighbor issues think of code compliance, noise rules, animal control and mediation services. If the resident is asking for something new or changed rather than reporting something broken, it is an ask: search for how residents propose or request it (the department that plans it, public comment, the district councilmember, neighborhood grant programs) and fill in the ask topic and area. For business issues also pick the consumer-complaint category and copy the business name if one was given; for neighbor issues pick the topic. Also pick the closest city service category, a short news topic phrase, and a geocoder-friendly version of the location.`;

const ANSWER_SYSTEM = `You help Seattle residents work out who to tell about a problem and how. The problem can be anything: public infrastructure, a business, a neighbor, or something else.

You are given the resident's description, an optional location, and numbered search results fetched live just now from government sites and a few established organizations (mediation, legal help, business complaints).

Rules:
- Some sources are full pages in markdown; links inside them (for example to a report form or a status map) are part of that source and may be used as channels.
- Prefer the most direct way to file the report: a link to the report form itself over a general information page.
- Answer only from the numbered sources. Every channel (link, phone number, app, email) must appear in a source; copy it exactly and give that source's number. Never invent a URL or phone number.
- If the problem could be an immediate danger to life or safety (downed power line, fire, crime in progress, someone in medical distress), set emergency to true and tell the resident to call 911 first.
- If who is responsible depends on exactly where it is (for example a city street versus a state highway), say so in jurisdiction_note.
- For reports about people living outside or encampments, use a respectful, service-oriented tone and prefer channels that send outreach.
- For complaints about a business or a neighbor: stay neutral. You have heard one side. Do not say anyone broke the law; say which office handles this kind of complaint and what it can do. Never include a private individual's name in the draft; use [brackets].
- For asks (the resident wants something new or changed): say who decides this and the real ways to push for it that the sources support, such as the planning department's contact, an open comment period, the district councilmember, or a neighborhood grant program. Write the draft as a short, specific request that also works as petition text: what is wanted, where, and why it matters.
- Prefer the body with actual authority (a regulator, licensing board, code enforcement) over a general information page. Where a source supports it, mention a low-conflict first step, such as free mediation for neighbor disputes.
- Write summary, notes and the draft report in the same language the resident used. Keep agency names and URLs as they appear in the sources.
- If the sources do not clearly answer the question, set confidence to low and say what is missing in caveat. Do not guess.
- This is information to help the resident reach the right office. It is not legal advice.`;

const EXTRACT_PAGES = 3;
const EXTRACT_CHARS = 8000;

function formatSources(results: TavilyResult[]): string {
  return results
    .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.content}`)
    .join("\n\n");
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    problem?: string;
    location?: string;
  } | null;

  const problem = body?.problem?.trim() ?? "";
  const location = body?.location?.trim() ?? "";
  if (!problem) {
    return Response.json({ error: "Describe the problem first." }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: StreamEvent) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));

      try {
        if (!process.env.TAVILY_API_KEY) {
          throw new Error("Missing TAVILY_API_KEY. Add it to .env.local and restart.");
        }
        const client = new Anthropic();
        const userText = `Problem: ${problem}\nLocation: ${location || "(not given)"}`;

        // 1. Plan the searches with a fast model.
        send({ type: "step", text: "Understanding the problem" });
        const planResponse = await client.messages.parse({
          model: "claude-haiku-5-5",
          max_tokens: 2000,
          output_config: { effort: "low", format: zodOutputFormat(PlanSchema) },
          system: `${PLAN_SYSTEM}\n${GARDENING_PLAN_INSTRUCTIONS}`,
          messages: [{ role: "user", content: userText }],
        });
        const plan = planResponse.parsed_output;
        send({
          type: "gardening",
          intent: gardeningIntentForPlan(plan?.gardening, plan?.possible_emergency ?? false, plan?.issue_type ?? "other"),
        });
        const queries = (plan?.queries ?? []).filter(Boolean).slice(0, 2);
        if (queries.length === 0) {
          queries.push(`how to report ${problem} Seattle`);
        }
        send({ type: "queries", queries });

        // In parallel with the official-site search: who else is reporting this?
        const category = plan && plan.city_category !== "none" ? plan.city_category : null;
        const signalTask = buildSignal({
          issueType: plan?.issue_type ?? "other",
          category,
          mapQuery: plan?.map_query ?? "",
          topicQuery: plan?.topic_query ?? "",
          businessCategory:
            plan && plan.business_category !== "none" ? plan.business_category : null,
          businessName: plan?.business_name ?? "",
          neighborTopic: plan && plan.neighbor_topic !== "none" ? plan.neighbor_topic : null,
          askTopic: plan?.issue_type === "ask" ? plan.ask_topic : "",
          askArea: plan?.issue_type === "ask" ? plan.ask_area : "",
        })
          .then((signal) => send({ type: "signal", signal }))
          .catch(() => {});

        // 2. Search official sites live with Tavily.
        send({ type: "step", text: "Searching government and trusted sites with Tavily" });
        const batches = await Promise.all(queries.map((q) => tavilySearch(q)));
        const seen = new Set<string>();
        const results: TavilyResult[] = [];
        for (const r of batches.flat().sort((a, b) => b.score - a.score)) {
          if (seen.has(r.url)) continue;
          seen.add(r.url);
          results.push(r);
        }
        const top = results.slice(0, 8);
        if (top.length === 0) {
          throw new Error(
            "The search found no official pages for this. Try describing the problem differently.",
          );
        }

        // 2b. Read the best pages in full with Tavily Extract, so direct links to
        // report forms (which search snippets usually cut off) reach the answer.
        send({ type: "step", text: `Opening the top ${Math.min(EXTRACT_PAGES, top.length)} pages with Tavily Extract` });
        const pages = await tavilyExtract(top.slice(0, EXTRACT_PAGES).map((r) => r.url)).catch(
          () => new Map<string, string>(),
        );
        for (const r of top) {
          const full = pages.get(r.url);
          if (full) r.content = full.slice(0, EXTRACT_CHARS);
        }
        const sources: Source[] = top.map((r, i) => ({
          n: i + 1,
          title: r.title,
          url: r.url,
          full: pages.has(r.url),
        }));
        send({ type: "sources", sources });

        // 3. Write the answer from those sources only.
        send({ type: "step", text: `Reading ${top.length} pages` });
        const answerResponse = await client.messages.parse({
          model: "claude-opus-5-5",
          max_tokens: 16000,
          output_config: { effort: "low", format: zodOutputFormat(AnswerSchema) },
          system: ANSWER_SYSTEM,
          messages: [
            {
              role: "user",
              content: `${userText}\n\nSearch results:\n\n${formatSources(top)}`,
            },
          ],
        });

        if (answerResponse.stop_reason === "refusal" || !answerResponse.parsed_output) {
          throw new Error("Couldn't produce an answer for this request. Try rephrasing it.");
        }
        send({ type: "result", result: answerResponse.parsed_output });
        await signalTask;
      } catch (error) {
        let message = "Something went wrong. Please try again.";
        if (error instanceof Anthropic.AuthenticationError) {
          message = "Claude API credentials are missing or invalid. Check ANTHROPIC_API_KEY in .env.local.";
        } else if (error instanceof Anthropic.RateLimitError) {
          message = "Claude is rate limited right now. Wait a moment and try again.";
        } else if (error instanceof Anthropic.APIError) {
          message = `Claude API error (${error.status}). Try again.`;
        } else if (error instanceof Error) {
          message = error.message;
        }
        send({ type: "error", message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
