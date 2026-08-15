import { AlertCircle, CheckCircle2, Database, ShieldCheck } from "lucide-react";
import type { DashboardBundle } from "@/types/dashboard";

function Completeness({ label, value }: { label: string; value: number }) {
  return <div><div className="mb-1.5 flex justify-between text-xs"><span className="font-semibold text-[#53617a]">{label}</span><span className="font-extrabold text-[#243958]">{(100 * value).toFixed(0)}%</span></div><div className="h-2 overflow-hidden rounded-full bg-[#e8ecf2]"><div className="h-full rounded-full bg-gradient-to-r from-[#315fe4] to-[#16a085]" style={{ width: `${Math.max(0, Math.min(100, 100 * value))}%` }} /></div></div>;
}

export function QualityPanel({ bundle }: { bundle: DashboardBundle }) {
  const quality = bundle.quality;
  const queues = [
    ["Backfill current stage", quality.statusMissingWithActivity, "Notes exist but stage is blank"],
    ["Verify contact activity", quality.noStatusNoActivity, "No stage and no recorded activity"],
    ["Validate join signal", quality.joinedSignals - quality.joinedStatus, "Notes indicate joined but status does not"],
    ["Repair ZIP", quality.zipMissing, "Missing or unusable ZIP"],
    ["Classify manual source", quality.manualEntries, "Excluded from Meta metrics by default"],
  ] as const;
  return (
    <section className="panel p-5 lg:p-6" id="data-quality">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><div className="section-kicker">Reliability</div><h2 className="section-title mt-1">Data quality & operating queue</h2><p className="muted mt-1 text-sm">Use this before treating a pattern as a business conclusion.</p></div><div className="flex items-center gap-2 rounded-xl bg-[#eef3ff] px-3.5 py-2 text-[#2855d9]"><ShieldCheck size={18} /><span className="text-sm font-extrabold">{quality.score}/100 quality score</span></div></div>
      <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="space-y-4 rounded-2xl bg-[#f6f8fb] p-4"><Completeness label="Structured status" value={quality.statusCompleteness} /><Completeness label="Usable ZIP" value={quality.zipCompleteness} /><Completeness label="Any recorded activity" value={quality.activityCompleteness} /><div className="rounded-xl border border-[#dde4ed] bg-white p-3 text-xs leading-5 text-[#647188]"><Database size={15} className="mb-1 text-[#2855d9]" /><strong className="text-[#243958]">Source snapshot:</strong> {quality.leadEvents.toLocaleString()} lead events and {quality.uniqueContacts.toLocaleString()} deduplicated contacts.</div></div>
        <div className="overflow-auto rounded-xl border border-[#e3e8f0]"><table className="data-table" aria-label="Data cleanup queue"><thead><tr><th>Queue</th><th>Records</th><th>Why it matters</th></tr></thead><tbody>{queues.map(([queue, records, reason]) => <tr key={queue} className="!cursor-default"><td className="font-bold text-[#293e5f]">{queue}</td><td className="text-lg font-extrabold text-[#2855d9]">{records}</td><td className="text-[#68758a]">{reason}</td></tr>)}</tbody></table></div>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-2">{quality.warnings.map((warning, index) => <div key={warning} className={`flex gap-2.5 rounded-xl border p-3 text-xs leading-5 ${index < 2 ? "border-[#f1d7b1] bg-[#fff8ec] text-[#76501c]" : "border-[#dfe5ed] bg-[#f7f9fc] text-[#5c697e]"}`}>{index < 2 ? <AlertCircle size={16} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#66809e]" />}<span>{warning}</span></div>)}</div>
      <details className="mt-5 rounded-xl border border-[#e1e6ee] bg-white p-4"><summary className="cursor-pointer text-sm font-extrabold text-[#293e5f]">Methodology, exclusions, and public data sources</summary><div className="mt-4 grid gap-5 text-xs leading-5 text-[#647188] lg:grid-cols-3"><div><h3 className="mb-2 font-extrabold text-[#293e5f]">Core definitions</h3>{Object.entries(bundle.methodology).map(([key, value]) => <p key={key} className="mb-2"><strong className="capitalize text-[#40516b]">{key.replace(/([A-Z])/g, " $1")}:</strong> {value}</p>)}</div><div><h3 className="mb-2 font-extrabold text-[#293e5f]">Excluded workbook sheets</h3>{quality.excludedSheets.map((item) => <p key={item.sheet} className="mb-2"><strong className="text-[#40516b]">{item.sheet}:</strong> {item.reason}</p>)}</div><div><h3 className="mb-2 font-extrabold text-[#293e5f]">Public market data</h3><p>Exact child bands: <a className="font-bold text-[#2855d9] underline" href="https://api.census.gov/data/2020/dec/dhc/groups/PCT12.html" target="_blank" rel="noreferrer">2020 Census PCT12</a>.</p><p className="mt-2">Community context: <a className="font-bold text-[#2855d9] underline" href="https://api.census.gov/data/2024/acs/acs5/groups/B02018.html" target="_blank" rel="noreferrer">2024 ACS B02018</a>.</p><p className="mt-2">ZCTAs approximate postal ZIP delivery areas. Demographic estimates describe areas, never individual leads.</p></div></div></details>
    </section>
  );
}
