"use client";

import { useState } from "react";
import type { Audience, DriveBand, OpportunityAction, PenetrationBucket, ZipOpportunity } from "@/types/dashboard";

const ACTION_STYLE: Record<OpportunityAction, string> = {
  "Never reached": "bg-[#fdeceb] text-[#b4413c]",
  "Grow coverage": "bg-[#e9edff] text-[#4155bb]",
  "Fix follow-up": "bg-[#fff0dc] text-[#a8610c]",
  "Defend & deepen": "bg-[#e2f5ef] text-[#08765f]",
};

const BAND_STYLE: Record<DriveBand, string> = {
  core: "bg-[#e2f5ef] text-[#08765f]",
  comfortable: "bg-[#eef3ff] text-[#2855d9]",
  stretch: "bg-[#f4f0fb] text-[#6b4fb8]",
  outside: "bg-[#f5f2ec] text-[#8a7150]",
  unknown: "bg-[#eef1f5] text-[#68758a]",
};

const BAND_LABEL: Record<DriveBand, string> = {
  core: "Core",
  comfortable: "Comfort",
  stretch: "Stretch",
  outside: "Outside",
  unknown: "—",
};

type BucketTab = PenetrationBucket | "all";

/**
 * Tab copy is the sentence each group is meant to provoke, not a category name.
 * The ranking underneath is unchanged; only which rows are visible changes, so
 * a ZIP keeps the same rank however it is reached.
 */
const TABS: Array<{ id: BucketTab; label: string; blurb: string }> = [
  { id: "all", label: "All ZIPs", blurb: "Every ZIP in the selected drive-time scope, ranked by opportunity." },
  { id: "stronghold", label: "Where we are winning", blurb: "At or above our own par of leads per 1,000 in the selected audience. Protect these — and check the unknown-outcome column, because a stronghold can still be leaking at follow-up." },
  { id: "underPenetrated", label: "Reaching, but thinly", blurb: "These ZIPs produce leads at below our own par. The families are there and the drive is acceptable; the coverage is not." },
  { id: "neverReached", label: "Never reached", blurb: "Not one enquiry, ever, from a ZIP inside the catchment. These are invisible in the workbook and only appear because the ZIP list comes from the Census." },
];

function number(value: number | null, digits = 0): string {
  return value == null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function OpportunityTable({
  audience,
  rows,
  selectedZip,
  onSelectZip,
  bucket,
  onBucketChange,
  benchmark,
}: {
  audience: Audience;
  rows: ZipOpportunity[];
  selectedZip: string | null;
  onSelectZip: (zipCode: string) => void;
  bucket: BucketTab;
  onBucketChange: (bucket: BucketTab) => void;
  benchmark: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const filtered = bucket === "all" ? rows : rows.filter((zip) => zip.bucket === bucket);
  const visible = expanded ? filtered : filtered.slice(0, 15);
  const activeTab = TABS.find((tab) => tab.id === bucket) ?? TABS[0];
  const counts: Record<BucketTab, number> = {
    all: rows.length,
    stronghold: rows.filter((zip) => zip.bucket === "stronghold").length,
    underPenetrated: rows.filter((zip) => zip.bucket === "underPenetrated").length,
    neverReached: rows.filter((zip) => zip.bucket === "neverReached").length,
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Penetration bucket">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={bucket === tab.id}
            onClick={() => { onBucketChange(tab.id); setExpanded(false); }}
            className={`rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
              bucket === tab.id
                ? "bg-[#14213a] text-white"
                : "border border-[#dce3ed] text-[#53617a] hover:bg-[#f3f6fa]"
            }`}
          >
            {tab.label}
            <span className={`ml-2 rounded-full px-1.5 py-0.5 text-[0.62rem] ${bucket === tab.id ? "bg-white/15" : "bg-[#eef1f5]"}`}>
              {counts[tab.id]}
            </span>
          </button>
        ))}
      </div>
      <p className="mb-4 text-xs leading-5 text-[#748096]">
        {activeTab.blurb}
        {bucket === "stronghold" || bucket === "underPenetrated"
          ? ` Par is currently ${benchmark.toFixed(2)} leads per 1,000 ${audience.shortLabel.toLowerCase()}.`
          : ""}
      </p>

      <div className="max-h-[610px] overflow-auto rounded-xl border border-[#e3e8f0]">
        <table className="data-table" aria-label="Ranked ZIP opportunity table">
          <thead><tr>
            <th>Rank</th><th>ZIP</th><th>Action</th><th>{audience.shortLabel} 5–13</th><th>Reachable</th><th>Leads</th><th>Positive</th><th>Unknown</th><th>Leads / 1k</th><th>Score</th><th>Drive</th>
          </tr></thead>
          <tbody>
            {visible.map((zip) => (
              <tr key={zip.zipCode} data-selected={zip.zipCode === selectedZip} onClick={() => onSelectZip(zip.zipCode)}>
                <td className="text-[#8994a6]">{rows.indexOf(zip) + 1}</td>
                <td><div className="font-extrabold text-[#1c3154]">{zip.zipCode}</div><div className="mt-0.5 max-w-36 truncate text-[0.68rem] text-[#788499]">{zip.area}</div></td>
                <td><span className={`inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[0.66rem] font-bold ${ACTION_STYLE[zip.action]}`}>{zip.action}</span></td>
                <td>
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    {number(zip.youthPopulation)}
                    {/* A narrow audience in one ZIP can have a margin wider than the
                        estimate. Flagging it here stops a 3-child count reading as a target. */}
                    {zip.marketConfidence === "Low" ? (
                      <span className="rounded-full bg-[#f5f2ec] px-1.5 py-0.5 text-[0.6rem] font-bold text-[#8a7150]" title="Margin of error is wide relative to this estimate">
                        ±
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="text-[#5b6a82]">{number(zip.reachableChildren)}</td>
                <td className={zip.uniqueLeads === 0 ? "font-bold text-[#b4413c]" : "font-bold"}>{number(zip.uniqueLeads)}</td>
                <td>{number(zip.positiveLeads)}</td>
                <td className={zip.unknownOutcomes ? "font-bold text-[#a8610c]" : ""}>{number(zip.unknownOutcomes)}</td>
                <td>{number(zip.penetrationPerThousand, 1)}</td>
                <td><span className="inline-flex min-w-9 justify-center rounded-lg bg-[#eef3ff] px-2 py-1 font-extrabold text-[#2855d9]">{zip.opportunityScore}</span></td>
                <td>
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="font-semibold text-[#344866]">{zip.nearestDriveMinutes == null ? "—" : `${Math.round(zip.nearestDriveMinutes)}m`}</span>
                    <span className={`rounded-full px-1.5 py-0.5 text-[0.6rem] font-bold ${BAND_STYLE[zip.driveBand]}`}>{BAND_LABEL[zip.driveBand]}</span>
                  </div>
                </td>
              </tr>
            ))}
            {visible.length === 0 ? (
              <tr><td colSpan={11} className="!cursor-default py-8 text-center text-xs text-[#8994a6]">No ZIPs in this group for the current filters.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {filtered.length > 15 ? (
        <button type="button" onClick={() => setExpanded((value) => !value)} className="mt-3 rounded-lg border border-[#dbe2ec] px-3 py-2 text-xs font-bold text-[#53617a] hover:bg-[#f4f6fa]">
          {expanded ? "Show top 15" : `Show all ${filtered.length} ZIPs`}
        </button>
      ) : null}
    </div>
  );
}
