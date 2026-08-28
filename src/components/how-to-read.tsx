import { BookOpen } from "lucide-react";
import type { DashboardBundle } from "@/types/dashboard";

/**
 * The definitions already travel inside the data bundle; this renders them.
 *
 * Keys are given readable titles in a fixed order so the panel reads as an
 * explanation rather than as a dump, and any key added to the build script
 * later still appears at the end instead of being silently dropped.
 */
const TITLES: Record<string, string> = {
  audience: "What counts as the market",
  audienceMethod: "How each audience is counted",
  audienceCaveat: "What a narrow audience does to the ranking",
  uniqueLead: "What counts as a lead",
  leadEvent: "What counts as a row",
  positiveIntent: "Positive intent",
  joinSignal: "Join signal — and why it is not an enrolment",
  unreachableOnly: "Unreachable",
  footprint: "Leads per 1,000 in the audience",
  benchmarkGap: "Internal par, and the gap to it",
  driveBands: "Why drive time replaces distance",
  driveTimeCaveat: "What the drive times miss",
  reachableChildren: "Reachable children",

  ageData: "Where the child counts come from",
  community: "Community demographics",
};

const ORDER = Object.keys(TITLES);

export function HowToRead({ bundle }: { bundle: DashboardBundle }) {
  const entries = Object.entries(bundle.methodology).sort(([left], [right]) => {
    const leftIndex = ORDER.indexOf(left);
    const rightIndex = ORDER.indexOf(right);
    return (leftIndex < 0 ? ORDER.length : leftIndex) - (rightIndex < 0 ? ORDER.length : rightIndex);
  });

  return (
    <details className="panel mb-5 p-4 lg:p-5">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-extrabold text-[#344866]">
        <BookOpen size={16} /> How to read this — every term defined
      </summary>
      <dl className="mt-5 grid gap-x-6 gap-y-4 md:grid-cols-2">
        {entries.map(([key, definition]) => (
          <div key={key}>
            <dt className="text-[0.78rem] font-extrabold text-[#28405f]">{TITLES[key] ?? key}</dt>
            <dd className="mt-1 text-[0.72rem] leading-5 text-[#6b7789]">{definition}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 rounded-xl border border-[#dce4f1] bg-[#eef3ff] p-3 text-[0.7rem] leading-5 text-[#526482]">
        Par is the 75th percentile of our <em>own</em> ZIPs, so closing every gap on this
        page means matching our best areas — not saturating the market. Use it to decide
        where to go first, and the leads-per-1,000 figure to judge how much room is left overall.
      </p>
    </details>
  );
}
