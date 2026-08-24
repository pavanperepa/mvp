import { AlertTriangle, BadgeCheck, MapPinOff } from "lucide-react";
import type { ExecutiveKpis } from "@/types/dashboard";

const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

export function DataQualitySummary({ kpis }: { kpis: ExecutiveKpis }) {
  const unknownRate = kpis.uniqueLeads ? kpis.unknownOutcomes / kpis.uniqueLeads : 0;
  const missingZipRate = 1 - kpis.zipCoverage;
  return (
    <section className="panel mb-5 grid gap-3 p-4 md:grid-cols-[1fr_auto_auto] md:items-center" aria-label="Data quality summary">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#fff0dc] text-[#a8610c]"><AlertTriangle size={18} /></span>
        <div>
          <div className="text-sm font-extrabold text-[#304561]">The largest operating gap is follow-up visibility</div>
          <p className="mt-1 text-xs leading-5 text-[#748096]">Unknown means every recorded CRM row for that contact has a blank structured status.</p>
        </div>
      </div>
      <div className="flex items-center gap-2 rounded-xl bg-[#fff8ec] px-3 py-2 text-xs font-bold text-[#76501c]">
        <AlertTriangle size={14} /> {kpis.unknownOutcomes} unknown ({percent.format(unknownRate)})
      </div>
      <div className="flex items-center gap-2 rounded-xl bg-[#f3f6fa] px-3 py-2 text-xs font-bold text-[#53617a]">
        {missingZipRate > 0.1 ? <MapPinOff size={14} /> : <BadgeCheck size={14} />}
        {percent.format(missingZipRate)} missing ZIP
      </div>
    </section>
  );
}
