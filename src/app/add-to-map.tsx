"use client";

import Link from "next/link";
import { useState } from "react";
import type { Category, NewReport, Report } from "@/lib/report";
import type { Answer, Signal, Source } from "@/lib/schema";

// City service-request categories → the map's categories.
const MAP_CATEGORY: Record<string, Category> = {
  Pothole: "pothole",
  "Streetlight Maintenance": "streetlight",
  "Damaged Sidewalk": "sidewalk",
};

type Props = {
  problem: string;
  result: Answer;
  signal: Signal | null;
  sources: Source[];
};

/** Saves the resident's report to the shared map through POST /api/reports. */
export function AddToMap({ problem, result, signal, sources }: Props) {
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const center = signal?.center ?? null;

  // The map is public. A pin on a neighbor's address would expose a private person
  // on one side's word, so neighbor issues are never saved to it.
  if (signal?.issueType === "neighbor") {
    return (
      <p className="text-sm text-stone-500">
        Neighbor issues aren&apos;t added to the public map, to protect everyone&apos;s privacy.
      </p>
    );
  }

  if (!center) {
    return (
      <p className="text-sm text-stone-500">
        Add a street, intersection or place above to put this on the shared map.
      </p>
    );
  }

  async function save(reported: boolean) {
    if (!center) return;
    setState("saving");
    setError("");
    const text = problem.trim();
    const sourceUrl = sources.find((s) => result.sources_used.includes(s.n))?.url;
    const body: NewReport = {
      category: MAP_CATEGORY[signal?.category ?? ""] ?? "other",
      title: text.length > 70 ? `${text.slice(0, 67)}…` : text,
      description: text,
      lat: center.lat,
      lng: center.lng,
      address: center.label,
      status: reported ? "reported" : "open",
      ...(reported ? { reportedTo: { name: result.agency, sourceUrl } } : {}),
    };
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? `Couldn't save the report (${res.status}).`);
      }
      const saved = (await res.json()) as Report;
      setSavedId(saved.id);
      setState("saved");
    } catch (e) {
      setState("idle");
      setError(e instanceof Error ? e.message : "Couldn't save the report.");
    }
  }

  if (state === "saved") {
    return (
      <p className="text-sm text-emerald-800">
        Added to the map.{" "}
        <Link
          href={savedId ? `/map?report=${encodeURIComponent(savedId)}` : "/map"}
          className="font-medium underline underline-offset-2"
        >
          See it on the map
        </Link>
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={state === "saving"}
          onClick={() => save(true)}
          className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-900 disabled:opacity-50"
        >
          I reported it. Add it to the map
        </button>
        <button
          type="button"
          disabled={state === "saving"}
          onClick={() => save(false)}
          className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-800 transition hover:border-emerald-700 disabled:opacity-50"
        >
          Add to the map, not reported yet
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
