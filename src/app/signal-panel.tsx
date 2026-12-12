"use client";

import { useState } from "react";
import type { Signal, Tally } from "@/lib/schema";

const LEVEL_STYLE: Record<Signal["level"], { dot: string; label: string; ring: string }> = {
  widespread: { dot: "bg-red-500", label: "Widely reported", ring: "border-red-200 bg-red-50" },
  some: { dot: "bg-amber-500", label: "Some reports", ring: "border-amber-200 bg-amber-50" },
  first: { dot: "bg-stone-400", label: "No reports yet", ring: "border-stone-200 bg-stone-50" },
};

const OPEN_STATUSES = new Set(["New", "Open", "Reported", "Duplicate (Open)"]);

function shortDate(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-lg bg-white px-3 py-2.5 ring-1 ring-stone-200">
      <div className="text-2xl font-semibold tabular-nums tracking-tight text-stone-900">
        {value}
      </div>
      <div className="text-xs leading-snug text-stone-500">{label}</div>
    </div>
  );
}

// "This is happening to me too": an anonymous count kept by this app, by kind of issue only.
function CountMeIn({ tally, isAsk }: { tally: Tally; isAsk: boolean }) {
  const [count, setCount] = useState(tally.count30);
  const [state, setState] = useState<"idle" | "saving" | "done" | "error">("idle");

  async function add() {
    setState("saving");
    try {
      const res = await fetch("/api/tally", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: tally.key }),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { count30: number };
      setCount(data.count30);
      setState("done");
    } catch {
      setState("error");
    }
  }

  const others = state === "done" ? count - 1 : count;
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-stone-50 px-4 py-3 ring-1 ring-stone-200">
      <p className="min-w-0 flex-1 text-sm text-stone-700">
        {state === "done" && others === 0 ? (
          <span className="text-emerald-800">
            You&apos;re counted, and the first to say so here in the last 30 days.
          </span>
        ) : (
          <>
            {state === "done" && <span className="text-emerald-800">You&apos;re counted, along with </span>}
            <span className="text-xl font-semibold tabular-nums text-stone-900">{others}</span>{" "}
            {state === "done"
              ? others === 1 ? "other person" : "others"
              : `${others === 1 ? "person" : "people"} using this site ${isAsk ? (others === 1 ? "wants this too" : "want this too") : "said the same"}`}{" "}
            in the last 30 days
            {tally.label !== "other" && <span className="text-stone-500"> ({tally.label})</span>}.
          </>
        )}
        {state === "error" && <span className="text-red-700"> Couldn&apos;t save. Try again.</span>}
      </p>
      {state !== "done" && (
        <button
          type="button"
          onClick={add}
          disabled={state === "saving"}
          className="shrink-0 rounded-full bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
        >
          {isAsk ? "I want this too" : "Me too"}
        </button>
      )}
    </div>
  );
}

const MENTION_LABEL: Record<Signal["mentions"][number]["kind"], string> = {
  news: "News",
  community: "Neighborhood",
  social: "Public post",
  reviews: "Reviews",
};

type Bar = { key: string; label: string; count: number };

function BarChart({ bars, caption, endLabel }: { bars: Bar[]; caption: string; endLabel: string }) {
  const weekly = bars.map((b) => ({ weekStart: b.key, label: b.label, count: b.count }));
  const max = Math.max(1, ...weekly.map((w) => w.count));
  return (
    <figure className="mt-4">
      <figcaption className="mb-2 text-xs text-stone-500">{caption}</figcaption>
      <div className="flex h-20 items-end gap-1.5" role="img" aria-label="Weekly report counts">
        {weekly.map((week, i) => (
          <div key={week.weekStart} className="flex h-full flex-1 flex-col justify-end">
            <span className="mb-0.5 text-center text-[10px] tabular-nums text-stone-500">
              {week.count}
            </span>
            <div
              title={`${week.label}: ${week.count}`}
              className={`rounded-t ${i === weekly.length - 1 ? "bg-emerald-700" : "bg-emerald-700/35"}`}
              style={{ height: `${Math.max(4, (week.count / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-stone-400">
        <span>{weekly[0]?.label}</span>
        <span>{endLabel}</span>
      </div>
    </figure>
  );
}

export function SignalPanel({ signal }: { signal: Signal }) {
  const style = LEVEL_STYLE[signal.level];
  const miles = (signal.radiusMeters / 1609).toFixed(1);
  const nearbyCount = signal.nearby
    ? `${signal.nearby.count}${signal.nearby.capped ? "+" : ""}`
    : null;

  return (
    <section className="mt-8 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className={`border-b px-5 py-4 sm:px-6 ${style.ring}`}>
        <div className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${style.dot}`} />
          <span className="text-xs font-medium uppercase tracking-wider text-stone-600">
            Is it just me? · {style.label}
          </span>
        </div>
        <p className="mt-1.5 text-lg font-semibold leading-snug text-stone-900">
          {signal.headline}
        </p>
        {signal.center && (
          <p className="mt-1 text-xs text-stone-500">
            Within {miles} mi of {signal.center.label}
          </p>
        )}
      </div>

      <div className="p-5 sm:p-6">
        {signal.tally && (
          <CountMeIn key={signal.tally.key} tally={signal.tally} isAsk={signal.issueType === "ask"} />
        )}

        {signal.ask && (
          <div className="mb-5">
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-stone-500">
              Petitions
            </h3>
            {signal.ask.petitions.length > 0 ? (
              <ul className="space-y-2">
                {signal.ask.petitions.map((petition) => (
                  <li key={petition.url} className="flex items-baseline gap-3 text-sm">
                    <a
                      href={petition.url}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 flex-1 text-stone-800 underline decoration-stone-300 underline-offset-2 hover:text-emerald-800"
                    >
                      <span className="line-clamp-1">{petition.title}</span>
                      <span className="text-xs text-stone-500 no-underline">{hostOf(petition.url)}</span>
                    </a>
                    <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-stone-900">
                      {petition.signatures !== null ? petition.signatures.toLocaleString() : "–"}
                      <span className="block text-[10px] font-normal text-stone-500">
                        {petition.signatures !== null ? "signatures" : "count not shown"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-stone-600">
                We didn&apos;t find a petition for {signal.ask.topic}
                {signal.ask.area && ` in ${signal.ask.area}`}.
              </p>
            )}
            <p className="mt-3 text-sm text-stone-600">
              {signal.ask.petitions.length > 0 ? "None of these quite yours? " : ""}
              <a
                href="https://www.change.org/start-a-petition"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-emerald-800 underline underline-offset-2"
              >
                Start a petition
              </a>{" "}
              and paste in the draft we write for you below.
            </p>

            {signal.ask.cityInput.length > 0 && (
              <>
                <h3 className="mb-2 mt-5 text-xs font-medium uppercase tracking-wider text-stone-500">
                  The city has asked for input
                </h3>
                <ul className="space-y-2">
                  {signal.ask.cityInput.map((page) => (
                    <li key={page.url} className="text-sm">
                      <a
                        href={page.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-stone-800 underline decoration-stone-300 underline-offset-2 hover:text-emerald-800"
                      >
                        <span className="line-clamp-1">{page.title}</span>
                      </a>
                      <span className="text-xs text-stone-500">
                        {hostOf(page.url)}
                        {shortDate(page.date) && ` · ${shortDate(page.date)}`} · check the page for
                        whether comments are still open
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-3 text-xs text-stone-400">
              Petitions and city pages found live with Tavily. Signature counts are read from the
              petition page and may lag.
            </p>
          </div>
        )}

        {signal.official && (
          <>
            <div className={`grid gap-2 ${signal.official.stats.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
              {signal.official.stats.map((stat) => (
                <Stat key={stat.label} value={stat.value} label={stat.label} />
              ))}
            </div>
            {signal.official.trend.length > 1 && (
              <BarChart
                bars={signal.official.trend.map((t, i) => ({ key: `${i}`, label: t.label, count: t.count }))}
                caption={signal.official.trendCaption}
                endLabel="this month so far"
              />
            )}
            {signal.official.rows.length > 0 && (
              <>
                <p className="mt-4 text-xs text-stone-500">{signal.official.rowsCaption}</p>
                <ul className="mt-1 space-y-1">
                  {signal.official.rows.map((row, i) => (
                    <li key={i} className="flex items-baseline gap-2 text-sm text-stone-700">
                      <span className="w-20 shrink-0 text-xs tabular-nums text-stone-400">
                        {new Date(row.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{row.text}</span>
                      <span className="shrink-0 text-xs text-stone-500">{row.status}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-3 text-xs text-stone-400">{signal.official.source}</p>
          </>
        )}
        {signal.category && (
          <>
            <div className="grid grid-cols-3 gap-2">
              <Stat value={nearbyCount ?? "–"} label="reports near here, 30 days" />
              <Stat
                value={signal.nearby ? String(signal.nearby.open) : "–"}
                label="of those still open"
              />
              <Stat
                value={signal.citywide30 !== null ? signal.citywide30.toLocaleString() : "–"}
                label="citywide, 30 days"
              />
            </div>
            {signal.weekly.length > 0 && (
              <BarChart
                bars={signal.weekly.map((w) => ({
                  key: w.weekStart,
                  label: `Week of ${shortDate(w.weekStart)}`,
                  count: w.count,
                }))}
                caption="Citywide reports per week, last 8 weeks"
                endLabel="this week"
              />
            )}
            {signal.recentNearby.length > 0 && (
              <ul className="mt-4 space-y-1">
                {signal.recentNearby.map((report, i) => (
                  <li key={i} className="flex items-baseline gap-2 text-sm text-stone-700">
                    <span className="w-12 shrink-0 text-xs tabular-nums text-stone-400">
                      {shortDate(report.date)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{report.address}</span>
                    <span
                      className={`shrink-0 text-xs ${
                        OPEN_STATUSES.has(report.status) ? "text-amber-700" : "text-stone-400"
                      }`}
                    >
                      {report.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-stone-400">
              City data: “{signal.category}” requests from Seattle&apos;s Find It, Fix It open
              data, live from data.seattle.gov.
            </p>
          </>
        )}

        {!signal.category && !signal.official && !signal.ask && (
          <p className="text-sm text-stone-600">
            {signal.issueType === "business" || signal.issueType === "neighbor"
              ? "The city's open data doesn't count this kind of complaint, so this is based on recent news and neighborhood posts only."
              : "The city doesn't publish report counts for this kind of problem, so this is based on recent news and neighborhood posts only."}
          </p>
        )}

        {signal.mentions.length > 0 && (
          <div className="mt-5 border-t border-stone-200 pt-4">
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-stone-500">
              People are talking about it
            </h3>
            <ul className="space-y-2">
              {signal.mentions.map((mention) => (
                <li key={mention.url} className="text-sm">
                  <a
                    href={mention.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-stone-800 underline decoration-stone-300 underline-offset-2 hover:text-emerald-800"
                  >
                    <span className="line-clamp-1">{mention.title}</span>
                  </a>
                  <span className="text-xs text-stone-500">
                    {MENTION_LABEL[mention.kind]} · {hostOf(mention.url)}
                    {shortDate(mention.date) && ` · ${shortDate(mention.date)}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
