"use client";

import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { formatMonth, getAustinCampaigns, monthOptions } from "@/lib/analytics";
import type { AudienceId, DashboardBundle, DashboardFilters, DriveScope, OutcomeFilter } from "@/types/dashboard";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

const OUTCOMES: Array<{ value: OutcomeFilter; label: string }> = [
  { value: "all", label: "All CRM leads" },
  { value: "positive", label: "Positive intent" },
  { value: "unreachable", label: "Unreachable / pending" },
  { value: "negative", label: "Negative / disqualified" },
  { value: "missing", label: "Outcome unknown" },
  { value: "miscellaneous", label: "Miscellaneous only" },
];

export function FilterBar({
  bundle,
  filters,
  onChange,
  onReset,
}: {
  bundle: DashboardBundle;
  filters: DashboardFilters;
  onChange: (filters: DashboardFilters) => void;
  onReset: () => void;
}) {
  const months = monthOptions(bundle.metadata.monthStart, bundle.metadata.monthEnd);
  const campaigns = getAustinCampaigns(bundle.leadFacts);
  const set = <Key extends keyof DashboardFilters>(key: Key, value: DashboardFilters[Key]) =>
    onChange({ ...filters, [key]: value });
  const catchment = Math.round(bundle.metadata.catchmentMinutes);
  const modeled = Math.round(bundle.metadata.maxModeledMinutes);
  const audiences = bundle.audiences ?? [];
  const defaultAudience = bundle.metadata.defaultAudience ?? "cricket";
  const selectedAudience = audiences.find((audience) => audience.id === filters.audience);
  const activeCount = Number(filters.monthStart !== bundle.metadata.monthStart)
    + Number(filters.monthEnd !== bundle.metadata.monthEnd)
    + Number(filters.campaign !== "all")
    + Number(filters.outcome !== "all")
    + Number(filters.driveScope !== "catchment")
    + Number(filters.audience !== defaultAudience);

  // The bar is sticky only where that is affordable. Stacked on a phone it is
  // most of the viewport, and pinning it there hides the map behind it.
  return (
    <section className="panel no-print z-20 mb-5 p-4 backdrop-blur-xl lg:sticky lg:top-3" aria-label="Dashboard filters">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.1em] text-[#53617a]">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#eaf0ff] text-[#2855d9]"><SlidersHorizontal size={14} /></span>
          Filter the workbook view
        </div>
        {activeCount > 0 ? <span className="rounded-full bg-[#2855d9] px-2.5 py-1 text-[0.65rem] font-extrabold text-white">{activeCount} active</span> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.3fr_1fr_1fr_1.3fr_1.1fr_1.1fr_auto]">
        <div>
          <span className="field-label">Market audience</span>
          <Select value={filters.audience} onValueChange={(value) => set("audience", value as AudienceId)}>
            <SelectTrigger
            aria-label="Market audience"
            ><SelectValue /></SelectTrigger>
            <SelectContent>
              {audiences.map((audience) => (
                <SelectItem key={audience.id} value={audience.id}>{audience.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <span className="field-label">From month</span>
          <Select value={filters.monthStart} onValueChange={(value) => set("monthStart", value)}>
            <SelectTrigger
            aria-label="From month"
            ><SelectValue /></SelectTrigger>
            <SelectContent>
              {months.filter((month) => month <= filters.monthEnd).map((month) => (
                <SelectItem key={month} value={month}>{formatMonth(month)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <span className="field-label">To month</span>
          <Select value={filters.monthEnd} onValueChange={(value) => set("monthEnd", value)}>
            <SelectTrigger
            aria-label="To month"
            ><SelectValue /></SelectTrigger>
            <SelectContent>
              {months.filter((month) => month >= filters.monthStart).map((month) => (
                <SelectItem key={month} value={month}>{formatMonth(month)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <span className="field-label">Campaign</span>
          <Select value={filters.campaign} onValueChange={(value) => set("campaign", value)}>
            <SelectTrigger
            aria-label="Campaign"
            ><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All workbook campaigns</SelectItem>
              {campaigns.map((campaign) => <SelectItem key={campaign} value={campaign}>{campaign}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <span className="field-label">CRM outcome</span>
          <Select value={filters.outcome} onValueChange={(value) => set("outcome", value as OutcomeFilter)}>
            <SelectTrigger
            aria-label="CRM outcome"
            ><SelectValue /></SelectTrigger>
            <SelectContent>
              {OUTCOMES.map((outcome) => <SelectItem key={outcome.value} value={outcome.value}>{outcome.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <span className="field-label">Drive-time scope</span>
          <Select value={filters.driveScope} onValueChange={(value) => set("driveScope", value as DriveScope)}>
            <SelectTrigger
            aria-label="Drive-time scope"
            ><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="catchment">Within {catchment} min · catchment</SelectItem>
              <SelectItem value="modeled">Within {modeled} min · incl. stretch</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="flex min-h-11 items-center justify-center gap-1.5 self-end rounded-xl border border-transparent px-4 text-xs font-bold text-[#53617a] transition hover:border-[#dce3ed] hover:bg-[#f3f6fa] disabled:opacity-40"
          aria-label="Reset filters"
          disabled={activeCount === 0}
        >
          <RotateCcw size={14} /> Reset
        </button>
      </div>
      {selectedAudience ? (
        <p className="mt-3 text-[0.69rem] leading-5 text-[#66748c]">
          <strong className="text-[#44546e]">{selectedAudience.label}:</strong> {selectedAudience.description}{" "}
          {filters.audience === "all"
            ? "Comparison baseline only — every registration on record is from a cricket-nation family."
            : "Market size, penetration and opportunity rank are all measured against this audience."}
        </p>
      ) : null}
    </section>
  );
}
