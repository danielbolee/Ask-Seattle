"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CATEGORY_STYLE } from "@/lib/categoryStyle";
import { CATEGORIES, type Category, type Report } from "@/lib/report";

const ReportsMap = dynamic(() => import("./ReportsMap"), {
  ssr: false,
  loading: () => <div className="map map-loading">Loading map…</div>,
});

const POLL_MS = 5_000;

type Feed = { reports: Report[]; fetchedAt: Date; error: boolean };

/** Polls GET /api/reports so reports submitted from the chat appear without a reload. */
function useReports(): Feed | null {
  const [feed, setFeed] = useState<Feed | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await fetch("/api/reports", { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const reports = (await res.json()) as Report[];
        setFeed({ reports, fetchedAt: new Date(), error: false });
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error("Failed to load reports", err);
        setFeed((prev) => ({ reports: prev?.reports ?? [], fetchedAt: prev?.fetchedAt ?? new Date(), error: true }));
      }
    };
    void load();
    const id = setInterval(() => void load(), POLL_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, []);
  return feed;
}

export default function MapShell() {
  const feed = useReports();
  const [hidden, setHidden] = useState<ReadonlySet<Category>>(new Set());

  const all = useMemo(() => feed?.reports ?? [], [feed]);
  const visible = useMemo(() => all.filter((r) => !hidden.has(r.category)), [all, hidden]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(CATEGORIES.map((k) => [k, 0])) as Record<Category, number>;
    for (const r of all) c[r.category] += 1;
    return c;
  }, [all]);
  const hasDemo = all.some((r) => r.isDemo);

  const toggle = (c: Category) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });

  const summary =
    feed === null
      ? "Loading reports…"
      : hidden.size === 0
        ? `${all.length} ${all.length === 1 ? "report" : "reports"} on the map`
        : `Showing ${visible.length} of ${all.length} reports`;

  return (
    <main className="shell">
      <ReportsMap reports={visible} now={feed?.fetchedAt ?? new Date(0)} />

      <aside className="panel" aria-label="Reports and filters">
        <header>
          <h1 className="sign">
            <span className="sign-text">Who do I tell?</span>
          </h1>
          <p className="lede">Problems Seattle residents have reported, and who they told.</p>
          <p className="lede">
            <Link href="/" className="reset">Report a problem</Link>
          </p>
        </header>

        <p className="summary" role="status">
          {summary}
        </p>
        {feed?.error && (
          <p className="error" role="alert">
            Can’t reach the reports server. Trying again every 5 seconds.
          </p>
        )}

        <fieldset className="filters">
          <legend>Show on map</legend>
          <ul>
            {CATEGORIES.map((c) => {
              const on = !hidden.has(c);
              return (
                <li key={c}>
                  <button type="button" className="chip" aria-pressed={on} onClick={() => toggle(c)}>
                    <span className="swatch" style={{ background: CATEGORY_STYLE[c].color }} aria-hidden="true" />
                    <span className="chip-label">{CATEGORY_STYLE[c].label}</span>
                    <span className="chip-count">{counts[c]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {hidden.size > 0 && (
            <button type="button" className="reset" onClick={() => setHidden(new Set())}>
              Show all categories
            </button>
          )}
        </fieldset>

        {feed !== null && visible.length === 0 && (
          <p className="empty">
            {all.length === 0
              ? "No reports yet. Reports appear here as soon as someone submits one."
              : "No reports match these filters. Turn a category back on to see its reports."}
          </p>
        )}

        {hasDemo && <p className="demo-note">Includes demo reports so the map isn’t empty during the preview.</p>}
      </aside>
    </main>
  );
}
