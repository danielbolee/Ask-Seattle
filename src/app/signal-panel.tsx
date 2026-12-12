import type { Signal } from "@/lib/schema";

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

function WeeklyChart({ weekly }: { weekly: Signal["weekly"] }) {
  const max = Math.max(1, ...weekly.map((w) => w.count));
  return (
    <figure className="mt-4">
      <figcaption className="mb-2 text-xs text-stone-500">
        Citywide reports per week, last 8 weeks
      </figcaption>
      <div className="flex h-20 items-end gap-1.5" role="img" aria-label="Weekly report counts">
        {weekly.map((week, i) => (
          <div key={week.weekStart} className="flex h-full flex-1 flex-col justify-end">
            <span className="mb-0.5 text-center text-[10px] tabular-nums text-stone-500">
              {week.count}
            </span>
            <div
              title={`Week of ${shortDate(week.weekStart)}: ${week.count} reports`}
              className={`rounded-t ${i === weekly.length - 1 ? "bg-emerald-700" : "bg-emerald-700/35"}`}
              style={{ height: `${Math.max(4, (week.count / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-stone-400">
        <span>{shortDate(weekly[0]?.weekStart)}</span>
        <span>this week</span>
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
            {signal.weekly.length > 0 && <WeeklyChart weekly={signal.weekly} />}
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

        {!signal.category && (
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
                    {mention.kind === "news" ? "News" : "Neighborhood"} · {hostOf(mention.url)}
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
