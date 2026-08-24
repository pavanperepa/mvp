"use client";

import { Archive } from "lucide-react";
import type { CampaignPerformance, CampaignZipCell } from "@/types/dashboard";
import { CampaignZipHeatmap } from "./campaign-zip-heatmap";

const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

function rate(value: number | null): string {
  return value == null ? "—" : percent.format(value);
}

/**
 * Kept collapsed and lead-only: which workbook campaign a family arrived
 * through, and nothing about what it cost. No advertising spend, cost per lead,
 * or platform metric appears anywhere in this dashboard.
 */
export function CampaignAppendix({
  rows,
  cells,
  selectedZip,
  onCellSelect,
}: {
  rows: CampaignPerformance[];
  cells: CampaignZipCell[];
  selectedZip: string | null;
  onCellSelect: (campaign: string, zipCode: string) => void;
}) {
  return (
    <details className="panel mb-5 p-4 lg:p-5">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-extrabold text-[#344866]">
        <Archive size={16} /> Appendix — which campaign each lead arrived through
      </summary>

      <p className="mt-4 text-xs leading-5 text-[#748096]">
        Campaign labels are recorded in the workbook by whoever logged the lead. They show
        how a family first reached us, not what any campaign cost.
      </p>

      <div className="mt-4 max-h-[420px] overflow-auto rounded-xl border border-[#e3e8f0]">
        <table className="data-table" aria-label="Leads by workbook campaign">
          <thead><tr><th>Campaign</th><th>Leads</th><th>Positive</th><th>Positive rate</th><th>Unknown</th><th>Unknown rate</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.campaign} className="!cursor-default">
                <td><div className="max-w-72 font-extrabold text-[#243958]">{row.campaign}</div></td>
                <td className="font-bold">{row.uniqueLeads.toLocaleString()}</td>
                <td>{row.positiveLeads.toLocaleString()}</td>
                <td>{rate(row.positiveRate)}</td>
                <td className={row.unknownOutcomes ? "font-bold text-[#a8610c]" : ""}>{row.unknownOutcomes.toLocaleString()}</td>
                <td>{rate(row.unknownRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-5">
        <div className="mb-3 text-[0.7rem] font-extrabold uppercase tracking-[0.08em] text-[#627087]">Campaign × ZIP</div>
        <CampaignZipHeatmap cells={cells} selectedZip={selectedZip} onCellSelect={onCellSelect} />
      </div>
    </details>
  );
}
