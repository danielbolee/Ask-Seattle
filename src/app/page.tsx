"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import type { Answer, Signal, Source, StreamEvent } from "@/lib/schema";
import { AddToMap } from "./add-to-map";
import { SignalPanel } from "./signal-panel";
import { TakeAction } from "./take-action";
import type { GardeningIntent } from "@/lib/gardeningIntent";

const GardeningPermitBuilder = dynamic(() => import("@/components/GardeningPermitBuilder"));

const EXAMPLES = [
  {
    label: "Planting-strip garden",
    problem: "I want a raised bed with herbs in the public planting strip between the sidewalk and the street",
    location: "10th Ave & E Pine St, Seattle",
  },
  {
    label: "Pothole",
    problem: "There's a deep pothole that's damaging cars",
    location: "Rainier Ave S near S Genesee St",
  },
  {
    label: "Streetlight out",
    problem: "The streetlight on my block has been out for two weeks",
    location: "Ballard, NW 65th St",
  },
  {
    label: "Someone needs help",
    problem:
      "There are people living in tents by the park and I'm worried about them in this cold. Who can send outreach?",
    location: "Near Cal Anderson Park",
  },
  {
    label: "Contractor took my deposit",
    problem:
      "A contractor took a $2,000 deposit for a fence three months ago, never started the work and stopped answering my calls",
    location: "",
  },
  {
    label: "Neighbor's dog barks all night",
    problem: "My neighbor's dog barks for hours every night and I can't sleep",
    location: "",
  },
  {
    label: "En español",
    problem: "Hay basura tirada ilegalmente en el callejón detrás de mi edificio",
    location: "Beacon Hill",
  },
];

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// Falls back to the source page when the value is a name (e.g. an app) and not a link.
function channelHref(type: string, value: string, sourceUrl?: string) {
  if (type === "phone") return `tel:${value.replace(/[^\d+]/g, "")}`;
  if (type === "email") return `mailto:${value}`;
  if (/^https?:\/\//.test(value)) return value;
  if (/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(value)) return `https://${value}`;
  return sourceUrl ?? "#";
}

export default function Home() {
  const [problem, setProblem] = useState("");
  const [location, setLocation] = useState("");
  const [loading, setLoading] = useState(false);
  const [steps, setSteps] = useState<string[]>([]);
  const [queries, setQueries] = useState<string[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [result, setResult] = useState<Answer | null>(null);
  const [signal, setSignal] = useState<Signal | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [retrievedOn, setRetrievedOn] = useState("");
  const [gardening, setGardening] = useState<GardeningIntent | null>(null);
  const [requestLocation, setRequestLocation] = useState("");

  async function run(p: string, l: string) {
    if (!p.trim() || loading) return;
    setLoading(true);
    setRetrievedOn(
      new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    );
    setSteps([]);
    setQueries([]);
    setSources([]);
    setResult(null);
    setSignal(null);
    setError("");
    setCopied(false);
    setGardening(null);
    setRequestLocation(l);

    try {
      const res = await fetch("/api/route-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problem: p, location: l }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "The request failed. Please try again.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as StreamEvent;
          if (event.type === "step") setSteps((s) => [...s, event.text]);
          else if (event.type === "queries") setQueries(event.queries);
          else if (event.type === "sources") setSources(event.sources);
          else if (event.type === "signal") setSignal(event.signal);
          else if (event.type === "gardening") setGardening(event.intent);
          else if (event.type === "result") setResult(event.result);
          else if (event.type === "error") setError(event.message);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function tryExample(ex: (typeof EXAMPLES)[number]) {
    setProblem(ex.problem);
    setLocation(ex.location);
    run(ex.problem, ex.location);
  }

  async function copyReport() {
    if (!result) return;
    await navigator.clipboard.writeText(result.draft_report);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const used = new Set(result?.sources_used ?? []);
  const shownSources = result ? sources.filter((s) => used.has(s.n)) : sources;

  return (
    <div className="min-h-dvh bg-[#faf8f4]">
    <main className="mx-auto w-full max-w-2xl px-5 py-12 sm:py-16">
      <header className="mb-8">
        <div className="mb-3 flex items-center justify-between text-sm font-medium tracking-wide text-emerald-800">
          <span>Seattle · City Hall Decoded</span>
          <Link href="/map" className="underline underline-offset-2 hover:text-emerald-950">
            See the map of reports
          </Link>
        </div>
        <h1 className="text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl">
          Ask Seattle
        </h1>
        <p className="mt-3 text-lg text-stone-600">
          A pothole, a business that wronged you, a problem with a neighbor. Describe it, see if
          others are dealing with it too, find who can act on it, and get your complaint written
          for you.
        </p>
      </header>

      <Link href="/planting-strip" className="mb-5 block rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900 hover:bg-emerald-100">
        Planning a raised bed? Check your planting-strip frontage and width.
      </Link>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(problem, location);
        }}
        className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <label htmlFor="problem" className="mb-1.5 block text-sm font-medium text-stone-700">
          What&apos;s up?
        </label>
        <textarea
          id="problem"
          value={problem}
          onChange={(e) => setProblem(e.target.value)}
          rows={3}
          placeholder="A streetlight is out, a landlord won't return my deposit… in any language"
          className="w-full resize-none rounded-lg border border-stone-300 px-3 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
        />
        <label
          htmlFor="location"
          className="mb-1.5 mt-3 block text-sm font-medium text-stone-700"
        >
          Where? <span className="font-normal text-stone-400">(optional)</span>
        </label>
        <input
          id="location"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Street, intersection or neighborhood"
          className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
        />
        <button
          type="submit"
          disabled={loading || !problem.trim()}
          className="mt-4 w-full rounded-lg bg-emerald-800 px-4 py-3 text-base font-medium text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Finding the right office…" : "Ask"}
        </button>
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-stone-500">Try:</span>
        {EXAMPLES.map((ex) => (
          <button
            key={ex.label}
            type="button"
            disabled={loading}
            onClick={() => tryExample(ex)}
            className="rounded-full border border-stone-300 bg-white px-3 py-1 text-sm text-stone-700 transition hover:border-emerald-700 hover:text-emerald-800 disabled:opacity-50"
          >
            {ex.label}
          </button>
        ))}
      </div>

      {(steps.length > 0 || error) && (
        <section aria-live="polite" className="mt-8 space-y-2">
          {steps.map((step, i) => {
            const active = loading && i === steps.length - 1;
            return (
              <div key={i} className="flex items-start gap-2.5 text-sm text-stone-600">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    active ? "animate-pulse bg-amber-500" : "bg-emerald-600"
                  }`}
                />
                <div>
                  <span className={active ? "text-stone-900" : ""}>{step}</span>
                  {step.startsWith("Searching") && queries.length > 0 && (
                    <ul className="mt-1 space-y-0.5">
                      {queries.map((q) => (
                        <li key={q} className="font-mono text-xs text-stone-500">
                          “{q}”
                        </li>
                      ))}
                    </ul>
                  )}
                  {step.startsWith("Reading") && sources.length > 0 && (
                    <p className="mt-1 text-xs text-stone-500">
                      {[...new Set(sources.map((s) => hostOf(s.url)))].join(" · ")}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}
        </section>
      )}

      {signal && <SignalPanel signal={signal} />}

      {result && (
        <section className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
          {result.emergency && (
            <div className="bg-red-600 px-5 py-3 text-white">
              <p className="font-semibold">If anyone is in danger, call 911 now.</p>
              {result.emergency_note && <p className="text-sm">{result.emergency_note}</p>}
            </div>
          )}

          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Who to tell
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-stone-900">
              {result.agency}
            </h2>
            <p className="mt-2 text-stone-700">{result.summary}</p>

            {result.jurisdiction_note && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {result.jurisdiction_note}
              </p>
            )}

            {result.channels.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {result.channels.map((c, i) => (
                  <a
                    key={i}
                    href={channelHref(c.type, c.value, sources.find((s) => s.n === c.source)?.url)}
                    target={c.type === "web" || c.type === "app" ? "_blank" : undefined}
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-medium transition ${
                      i === 0
                        ? "bg-emerald-800 text-white hover:bg-emerald-900"
                        : "border border-stone-300 text-stone-800 hover:border-emerald-700"
                    }`}
                  >
                    {c.label}
                    <sup className="opacity-70">{c.source}</sup>
                  </a>
                ))}
              </div>
            )}

            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-medium text-stone-700">Your report, ready to paste</h3>
                <button
                  type="button"
                  onClick={copyReport}
                  className="rounded-md border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 transition hover:border-emerald-700"
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="whitespace-pre-wrap rounded-lg bg-stone-50 px-4 py-3 text-sm leading-relaxed text-stone-800">
                {result.draft_report}
              </p>
            </div>

            {result.caveat && (
              <p className="mt-4 text-sm text-stone-600">
                <span className="font-medium text-stone-700">Worth knowing: </span>
                {result.caveat}
              </p>
            )}
          </div>

          {gardening && !result.emergency && <GardeningPermitBuilder intent={gardening} location={requestLocation} />}

          <div className="border-t border-stone-200 px-5 py-4 sm:px-6">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-stone-500">
              Take action
            </p>
            <TakeAction problem={problem} result={result} signal={signal} />
          </div>

          <div className="border-t border-stone-200 px-5 py-4 sm:px-6">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-stone-500">
              Add your voice
            </p>
            <AddToMap problem={problem} result={result} signal={signal} sources={sources} />
          </div>

          <div className="border-t border-stone-200 bg-stone-50 px-5 py-4 sm:px-6">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-stone-500">
              Sources · retrieved {retrievedOn}
            </p>
            <ol className="space-y-1.5">
              {shownSources.map((s) => (
                <li key={s.n} className="flex gap-2 text-sm">
                  <span className="w-5 shrink-0 text-right tabular-nums text-stone-400">{s.n}</span>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 text-stone-700 underline decoration-stone-300 underline-offset-2 hover:text-emerald-800"
                  >
                    <span className="line-clamp-1">{s.title}</span>
                    <span className="block text-xs text-stone-500 no-underline">
                      {hostOf(s.url)}
                      {s.full && " · read in full"}
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      <footer className="mt-10 text-xs text-stone-500">
        Not an official City of Seattle service and not legal advice. Answers come from
        government and other established sites searched live with Tavily and summarized by
        Claude; check the source before you rely on it.
      </footer>
    </main>
    </div>
  );
}
