"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import type { ZipAction, ZipStat } from "@/types/dashboard";

type SortKey = "zipCode" | "targetChildren" | "uniqueLeads" | "positiveLeads" | "footprint" | "benchmarkGap" | "selectedDistance";

const ACTION_STYLE: Record<ZipAction, string> = {
  "Grow coverage": "bg-[#e9edff] text-[#4155bb]",
  "Fix follow-up": "bg-[#fff0dc] text-[#a8610c]",
  "Defend & deepen": "bg-[#e2f5ef] text-[#08765f]",
  Monitor: "bg-[#eef1f5] text-[#68758a]",
};

const number = (value: number | null) => value?.toLocaleString(undefined, { maximumFractionDigits: 0 }) ?? "—";

export function ZipTable({ zipStats, selectedZip, onSelectZip }: { zipStats: ZipStat[]; selectedZip: string | null; onSelectZip: (zip: string) => void }) {
  const [sortKey, setSortKey] = useState<SortKey>("benchmarkGap");
  const [descending, setDescending] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const sorted = useMemo(() => [...zipStats].sort((left, right) => {
    const leftValue = left[sortKey] ?? -1;
    const rightValue = right[sortKey] ?? -1;
    if (typeof leftValue === "string" && typeof rightValue === "string") return (descending ? -1 : 1) * leftValue.localeCompare(rightValue);
    return (descending ? -1 : 1) * (Number(leftValue) - Number(rightValue));
  }), [zipStats, sortKey, descending]);
  const visible = expanded ? sorted : sorted.slice(0, 20);

  const sort = (key: SortKey) => {
    if (sortKey === key) setDescending((value) => !value);
    else { setSortKey(key); setDescending(key !== "zipCode"); }
  };
  const SortIcon = ({ column }: { column: SortKey }) => sortKey !== column ? <ChevronsUpDown size={12} /> : descending ? <ArrowDown size={12} /> : <ArrowUp size={12} />;
  const heading = (label: string, key: SortKey) => (
    <button type="button" onClick={() => sort(key)} className="flex items-center gap-1 font-inherit" aria-label={`Sort by ${label}`}>{label}<SortIcon column={key} /></button>
  );

  return (
    <div>
      <div className="max-h-[610px] overflow-auto rounded-xl border border-[#e3e8f0]">
        <table className="data-table" aria-label="Ranked ZIP market opportunity table">
          <thead><tr>
            <th>{heading("ZIP", "zipCode")}</th><th>Action</th><th>{heading("Target children", "targetChildren")}</th>
            <th>{heading("Leads", "uniqueLeads")}</th><th>{heading("Positive", "positiveLeads")}</th>
            <th>{heading("Leads / 1k", "footprint")}</th><th>{heading("Lead gap", "benchmarkGap")}</th>
            <th>{heading("Miles", "selectedDistance")}</th>
          </tr></thead>
          <tbody>
            {visible.map((zip) => (
              <tr key={zip.zipCode} data-selected={zip.zipCode === selectedZip} onClick={() => onSelectZip(zip.zipCode)}>
                <td><div className="font-extrabold text-[#1c3154]">{zip.zipCode}</div><div className="mt-0.5 max-w-36 truncate text-[0.68rem] text-[#788499]">{zip.area}</div></td>
                <td><span className={`inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[0.66rem] font-bold ${ACTION_STYLE[zip.action]}`}>{zip.action}</span></td>
                <td>{number(zip.targetChildren)}</td><td className="font-bold">{number(zip.uniqueLeads)}</td><td>{number(zip.positiveLeads)}</td>
                <td>{zip.footprint?.toFixed(1) ?? "—"}</td><td className="font-bold text-[#b33f65]">{number(zip.benchmarkGap)}</td><td>{zip.selectedDistance?.toFixed(1) ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > 20 && <button type="button" onClick={() => setExpanded((value) => !value)} className="mt-3 rounded-lg border border-[#dbe2ec] px-3 py-2 text-xs font-bold text-[#53617a] hover:bg-[#f4f6fa]">{expanded ? "Show top 20" : `Show all ${sorted.length} ZIPs`}</button>}
    </div>
  );
}
