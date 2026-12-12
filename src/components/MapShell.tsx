"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CATEGORY_STYLE } from "@/lib/categoryStyle";
import { reportsSignature } from "@/lib/feed";
import { CATEGORIES, type Category, type Report } from "@/lib/report";
import { CATEGORY_ICON } from "./categoryIcons";

const ReportsMap = dynamic(() => import("./ReportsMap"), {
  ssr: false,
  loading: () => (
    <div className="map map-loading" role="status">
      <span className="visually-hidden">Loading map</span>
    </div>
  ),
});

const POLL_MS = 5_000;

type Feed = { reports: Report[]; fetchedAt: Date; error: boolean };

/**
 * Polls GET /api/reports so reports submitted from the chat appear without a reload.
 * Each poll is scheduled after the previous one finishes (no overlap), polling pauses
 * while the tab is hidden, and unchanged results don't trigger a re-render.
 */
function useReports(): Feed | null {
  const [feed, setFeed] = useState<Feed | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastSignature: string | undefined;

    const load = async () => {
      clearTimeout(timer);
      try {
        const res = await fetch("/api/reports", { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const reports = (await res.json()) as Report[];
        const signature = reportsSignature(reports);
        const unchanged = signature === lastSignature;
        lastSignature = signature;
        // Compare outside the updater: React may run updaters later, after lastSignature moves on.
        setFeed((prev) => (prev && !prev.error && unchanged ? prev : { reports, fetchedAt: new Date(), error: false }));
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error("Failed to load reports", err);
        setFeed((prev) => ({ reports: prev?.reports ?? [], fetchedAt: prev?.fetchedAt ?? new Date(), error: true }));
      }
      if (!controller.signal.aborted && !document.hidden) timer = setTimeout(() => void load(), POLL_MS);
    };

    const onVisibility = () => {
      if (!document.hidden) void load();
      else clearTimeout(timer);
    };

    void load();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return feed;
}

export default function MapShell() {
  const feed = useReports();
  const [hidden, setHidden] = useState<ReadonlySet<Category>>(new Set());
  const [sheetOpen, setSheetOpen] = useState(false); // mobile bottom sheet only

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

      <aside className="panel" data-open={sheetOpen} aria-label="Reports and filters">
        <div className="panel-head">
          <h1 className="sign">
            <span className="sign-text">Who do I tell?</span>
          </h1>
          <button
            type="button"
            className="sheet-toggle"
            aria-expanded={sheetOpen}
            aria-controls="panel-body"
            onClick={() => setSheetOpen((o) => !o)}
          >
            {sheetOpen ? "Hide filters" : "Filters"}
            {hidden.size > 0 && (
              <span className="sheet-toggle-badge">
                {CATEGORIES.length - hidden.size}
                <span className="visually-hidden"> of {CATEGORIES.length} categories shown</span>
              </span>
            )}
          </button>
        </div>
        <p className="lede">Problems reported around downtown Seattle, and who they were told to.</p>

        <div className="summary-row">
          <p className="summary" role="status">
            {summary}
          </p>
          <Link href="/" className="cta">
            Report a problem
          </Link>
        </div>
        {feed?.error && (
          <p className="error" role="alert">
            Can’t reach the reports server. Trying again every 5 seconds.
          </p>
        )}

        <div className="collapsible" id="panel-body">
          <div className="collapsible-inner">
            <fieldset className="filters">
              <legend>Show on map</legend>
              <ul>
                {CATEGORIES.map((c) => {
                  const Icon = CATEGORY_ICON[c];
                  return (
                  <li key={c}>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={!hidden.has(c)}
                      onClick={() => toggle(c)}
                    >
                      <span className="swatch" style={{ background: CATEGORY_STYLE[c].color }} aria-hidden="true">
                        <Icon size={12} strokeWidth={2.5} />
                      </span>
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

            {feed !== null && !feed.error && visible.length === 0 && (
              <p className="empty">
                {all.length === 0
                  ? "No reports yet. Reports appear here as soon as someone submits one."
                  : "No reports match these filters. Turn a category back on to see its reports."}
              </p>
            )}

            {hasDemo && <p className="demo-note">Includes demo reports so the map isn’t empty during the preview.</p>}
          </div>
        </div>
      </aside>
    </main>
  );
}
