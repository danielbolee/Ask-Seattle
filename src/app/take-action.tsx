"use client";

import { useState } from "react";
import type { Answer, Signal } from "@/lib/schema";

const EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;

// Drafts often open with a "Subject: …" line. Split it off so it lands in the subject field.
function splitDraft(draft: string, fallback: string) {
  const match = draft.match(/^\s*Subject:\s*(.+)\n+/i);
  if (match) return { subject: match[1].trim(), body: draft.slice(match[0].length).trim() };
  return { subject: fallback, body: draft.trim() };
}

function mailto(to: string, subject: string, body: string) {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// The numbers behind "it's not just me", as sentences a councilmember's office can check.
function evidence(signal: Signal): string[] {
  const lines: string[] = [];
  if (signal.category && signal.nearby && signal.nearby.count > 0) {
    const n = `${signal.nearby.count}${signal.nearby.capped ? "+" : ""}`;
    lines.push(
      `The city's own service request data shows ${n} "${signal.category}" ${signal.nearby.count === 1 ? "report" : "reports"} within half a mile in the last 30 days, ${signal.nearby.open} of them still open.`,
    );
  }
  if (signal.category && signal.citywide30) {
    lines.push(`Citywide there were ${signal.citywide30.toLocaleString()} "${signal.category}" reports in the last 30 days.`);
  }
  for (const petition of signal.ask?.petitions ?? []) {
    if (petition.signatures) {
      lines.push(`A related petition has ${petition.signatures.toLocaleString()} signatures: ${petition.url}`);
    }
  }
  if (signal.tally && signal.tally.count30 > 0) {
    lines.push(
      `${signal.tally.count30} ${signal.tally.count30 === 1 ? "other resident has" : "other residents have"} flagged the same thing on "Who do I ask?" in the last 30 days.`,
    );
  }
  return lines;
}

export function TakeAction({
  problem,
  result,
  signal,
}: {
  problem: string;
  result: Answer;
  signal: Signal | null;
}) {
  const [copied, setCopied] = useState(false);
  const draft = splitDraft(result.draft_report, `Report: ${problem.slice(0, 70)}`);
  const agencyEmail = result.channels.find((c) => c.type === "email" && EMAIL.test(c.value.trim()))
    ?.value.trim();

  // Escalating to City Council fits public problems and asks, not private disputes.
  const council =
    signal && (signal.issueType === "public" || signal.issueType === "ask") ? signal.council : null;
  const letter = council
    ? [
        `Dear Councilmember ${council.name},`,
        "",
        `I live in District ${council.district} and I'm writing about an issue${signal?.center ? ` near ${signal.center.label}` : ""}.`,
        "",
        draft.body,
        "",
        ...(signal ? evidence(signal) : []),
        "",
        `I have ${signal?.issueType === "ask" ? "also raised this with" : "reported this to"} ${result.agency}. I'm asking your office to follow up with them and let me know what will be done and when.`,
        "",
        "Thank you,",
        "[Your name]",
        "[Your address or nearest cross streets]",
      ].join("\n")
    : "";

  async function copyLetter() {
    await navigator.clipboard.writeText(letter);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (!agencyEmail && !council) {
    return signal && !signal.center && (signal.issueType === "public" || signal.issueType === "ask") ? (
      <p className="text-sm text-stone-500">
        Add a location above and we&apos;ll find your City Council district and draft a letter to
        your councilmember.
      </p>
    ) : null;
  }

  const button =
    "inline-flex items-center rounded-full px-4 py-2 text-sm font-medium transition";
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {agencyEmail && (
          <a
            href={mailto(agencyEmail, draft.subject, draft.body)}
            className={`${button} bg-emerald-800 text-white hover:bg-emerald-900`}
          >
            Send this report by email
          </a>
        )}
        {council && (
          <a
            href={mailto(council.email, `District ${council.district}: ${draft.subject}`, letter)}
            className={`${button} border border-stone-300 text-stone-800 hover:border-emerald-700`}
          >
            Email my councilmember
          </a>
        )}
      </div>
      {agencyEmail && (
        <p className="mt-2 text-xs text-stone-500">
          Opens your email app with the report addressed to {agencyEmail}. Nothing is sent until
          you press send.
        </p>
      )}
      {council && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-stone-700">
            You&apos;re in District {council.district}: Councilmember{" "}
            <a href={council.pageUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              {council.name}
            </a>
            . See the letter
          </summary>
          <p className="mt-2 whitespace-pre-wrap rounded-lg bg-stone-50 px-4 py-3 leading-relaxed text-stone-800">
            {letter}
          </p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="text-xs text-stone-500">
              Goes to {council.email}, the address seattle.gov lists for reaching councilmembers.
            </p>
            <button
              type="button"
              onClick={copyLetter}
              className="shrink-0 rounded-md border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:border-emerald-700"
            >
              {copied ? "Copied" : "Copy letter"}
            </button>
          </div>
        </details>
      )}
    </div>
  );
}
