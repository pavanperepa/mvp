"use client";

import { Car, Info } from "lucide-react";
import type { Audience, DriveBand, MarketScope } from "@/types/dashboard";

const BAND_COLOR: Record<DriveBand, string> = {
  core: "#0b8f72",
  comfortable: "#2855d9",
  stretch: "#7657c7",
  outside: "#b08968",
  unknown: "#9aa7ba",
};

function compact(value: number): string {
  return value.toLocaleString("en-US");
}

/**
 * Shows how much of the youth market is actually within driving reach.
 *
 * Bands are shown rather than a single filtered total so a ZIP that sits just
 * outside the catchment stays visible and arguable, instead of disappearing.
 */
export function MarketScopePanel({ scope, driveTimeNote, audience }: { scope: MarketScope; driveTimeNote: string; audience: Audience }) {
  // "unknown" holds far-flung ZIPs that were never routed; showing it as a bar
  // would imply an addressable market that the weights already set to zero.
  const bands = scope.bands.filter((band) => band.zipCount > 0 && band.id !== "unknown");
  const widest = Math.max(...bands.map((band) => band.children), 1);

  return (
    <section className="panel mb-5 p-4 lg:p-5" aria-label="Addressable market by drive time">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="section-kicker">Opportunity scope</div>
          <h2 className="section-title mt-1">Who can actually get here</h2>
          <p className="muted mt-1 text-xs">
            Families rarely travel more than {Math.round(scope.catchmentMinutes)} minutes, so market size is
            reported by routed drive time rather than map distance. Counts below are{" "}
            <strong className="text-[#44546e]">{audience.label.toLowerCase()}</strong>, not the whole child population.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-[#e2f5ef] px-3 py-1.5 text-[0.69rem] font-bold text-[#08765f]">
          <Car size={14} /> {compact(scope.childrenWithinCatchment)} {audience.shortLabel.toLowerCase()} within {Math.round(scope.catchmentMinutes)} min
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#e2e7ef] bg-white p-3">
          <div className="text-[0.62rem] font-bold uppercase tracking-[0.06em] text-[#7a8699]">Within catchment</div>
          <div className="mt-1 text-2xl font-black text-[#203554]">{compact(scope.childrenWithinCatchment)}</div>
          <div className="mt-0.5 text-[0.66rem] text-[#788499]">{audience.shortLabel.toLowerCase()} 5–13 inside {Math.round(scope.catchmentMinutes)} min</div>
        </div>
        {scope.childrenAllBands > scope.childrenWithinCatchment ? (
          <div className="rounded-xl border border-[#e2e7ef] bg-white p-3">
            <div className="text-[0.62rem] font-bold uppercase tracking-[0.06em] text-[#7a8699]">All modeled bands</div>
            <div className="mt-1 text-2xl font-black text-[#203554]">{compact(scope.childrenAllBands)}</div>
            <div className="mt-0.5 text-[0.66rem] text-[#788499]">including stretch and beyond</div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#e2e7ef] bg-white p-3">
            <div className="text-[0.62rem] font-bold uppercase tracking-[0.06em] text-[#7a8699]">ZIPs in view</div>
            <div className="mt-1 text-2xl font-black text-[#203554]">
              {scope.bands.reduce((total, band) => total + band.zipCount, 0)}
            </div>
            <div className="mt-0.5 text-[0.66rem] text-[#788499]">switch scope to {"≥"}45 min to include stretch</div>
          </div>
        )}
        <div className="rounded-xl border border-[#e2e7ef] bg-white p-3">
          <div className="text-[0.62rem] font-bold uppercase tracking-[0.06em] text-[#7a8699]">Reachable (weighted)</div>
          <div className="mt-1 text-2xl font-black text-[#203554]">{compact(scope.reachableChildren)}</div>
          <div className="mt-0.5 text-[0.66rem] text-[#788499]">band-weighted planning figure</div>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {bands.map((band) => (
          <div key={band.id} className="flex items-center gap-3">
            <div className="w-40 shrink-0 text-[0.7rem] font-bold text-[#44546e]">{band.label}</div>
            <div className="h-5 flex-1 overflow-hidden rounded-full bg-[#f1f4f8]">
              <div
                className="h-full rounded-full transition-[width]"
                style={{ width: `${Math.max(2, (100 * band.children) / widest)}%`, background: BAND_COLOR[band.id] }}
              />
            </div>
            <div className="w-44 shrink-0 text-right text-[0.7rem] text-[#5b6a82]">
              <strong className="text-[#203554]">{compact(band.children)}</strong> {audience.shortLabel.toLowerCase()} · {band.zipCount} ZIPs ·{" "}
              <span title="Share of this band counted toward market size">×{band.weight.toFixed(2)}</span>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-4 flex items-start gap-2 rounded-xl border border-[#dce4f1] bg-[#eef3ff] p-3 text-[0.69rem] leading-5 text-[#526482]">
        <Info size={14} className="mt-0.5 shrink-0" />
        <span>{driveTimeNote} Distant ZIPs are down-weighted, never dropped, so leads from outside the catchment stay visible.</span>
      </p>
    </section>
  );
}
