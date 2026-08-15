"use client";

import { RotateCcw } from "lucide-react";
import { formatMonth } from "@/lib/analytics";
import type { DashboardBundle, DashboardFilters } from "@/types/dashboard";

const AGE_OPTIONS = [
  ["5_13", "Ages 5–13"],
  ["5_7", "Ages 5–7"],
  ["8_10", "Ages 8–10"],
  ["11_13", "Ages 11–13"],
] as const;

function monthOptions(start: string, end: string): string[] {
  const values: string[] = [];
  if (!start || !end) return values;
  let [year, month] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    values.push(`${year}-${String(month).padStart(2, "0")}`);
    if (++month === 13) { month = 1; year += 1; }
  }
  return values;
}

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
  const set = <Key extends keyof DashboardFilters>(key: Key, value: DashboardFilters[Key]) =>
    onChange({ ...filters, [key]: value });

  return (
    <section className="panel no-print sticky top-3 z-20 mb-5 p-3.5 backdrop-blur-xl" aria-label="Dashboard filters">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.1fr_1.3fr_1.3fr_auto_auto]">
        <label>
          <span className="field-label">From month</span>
          <select className="select-control" value={filters.monthStart} onChange={(event) => set("monthStart", event.target.value)}>
            {months.filter((month) => month <= filters.monthEnd).map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}
          </select>
        </label>
        <label>
          <span className="field-label">To month</span>
          <select className="select-control" value={filters.monthEnd} onChange={(event) => set("monthEnd", event.target.value)}>
            {months.filter((month) => month >= filters.monthStart).map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}
          </select>
        </label>
        <label>
          <span className="field-label">Facility</span>
          <select className="select-control" value={filters.facility} onChange={(event) => set("facility", event.target.value as DashboardFilters["facility"])}>
            <option value="all">All Austin</option>
            <option value="leander">Leander</option>
            <option value="pflugerville">Pflugerville</option>
          </select>
        </label>
        <label>
          <span className="field-label">Child population</span>
          <select className="select-control" value={filters.ageBand} onChange={(event) => set("ageBand", event.target.value as DashboardFilters["ageBand"])}>
            {AGE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>
          <span className="field-label">Campaign</span>
          <select className="select-control" value={filters.campaign} onChange={(event) => set("campaign", event.target.value)}>
            <option value="all">All campaigns</option>
            {bundle.campaigns.map((campaign) => <option key={campaign} value={campaign}>{campaign}</option>)}
          </select>
        </label>
        <label>
          <span className="field-label">Stage</span>
          <select className="select-control" value={filters.stage} onChange={(event) => set("stage", event.target.value)}>
            <option value="all">All stages</option>
            {bundle.stages.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
          </select>
        </label>
        <label className="flex min-h-16 items-end gap-2 rounded-xl border border-[#d9e0ea] bg-white px-3 pb-2.5 pt-2">
          <input
            type="checkbox"
            checked={filters.includeManual}
            onChange={(event) => set("includeManual", event.target.checked)}
            className="h-4 w-4 accent-[#2855d9]"
          />
          <span className="text-xs font-semibold leading-tight text-[#526078]">Include manual entries</span>
        </label>
        <button type="button" onClick={onReset} className="flex min-h-16 items-end justify-center gap-1.5 rounded-xl px-3 pb-3 text-xs font-bold text-[#53617a] hover:bg-[#f3f6fa]" aria-label="Reset filters">
          <RotateCcw size={14} /> Reset
        </button>
      </div>
    </section>
  );
}
