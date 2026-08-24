import { CircleHelp, MapPinned, Sparkles, Trophy, UsersRound } from "lucide-react";
import type { ExecutiveKpis } from "@/types/dashboard";

const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

export function ExecutiveSummary({ kpis }: { kpis: ExecutiveKpis }) {
  const unknownRate = kpis.uniqueLeads ? kpis.unknownOutcomes / kpis.uniqueLeads : 0;
  const cards = [
    {
      label: "CRM leads",
      value: kpis.uniqueLeads.toLocaleString(),
      detail: "Deduplicated contacts",
      icon: UsersRound,
      tone: "bg-[#eaf0ff] text-[#2855d9]",
    },
    {
      label: "Positive intent",
      value: kpis.positiveLeads.toLocaleString(),
      detail: "Interested, trial, or joined signal",
      icon: Sparkles,
      tone: "bg-[#e3f6f1] text-[#0b8f72]",
    },
    {
      label: "Recorded join signals",
      value: kpis.joinSignals.toLocaleString(),
      detail: "Not payment-confirmed enrollment",
      icon: Trophy,
      tone: "bg-[#e8f7ef] text-[#16845f]",
    },
    {
      label: "Outcome unknown",
      value: kpis.unknownOutcomes.toLocaleString(),
      detail: `${percent.format(unknownRate)} of selected leads`,
      icon: CircleHelp,
      tone: "bg-[#fff0dc] text-[#a8610c]",
    },
    {
      label: "Usable ZIP",
      value: percent.format(kpis.zipCoverage),
      detail: "Share of selected leads",
      icon: MapPinned,
      tone: "bg-[#eef1f5] text-[#52627b]",
    },
  ] as const;

  return (
    <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Executive lead summary">
      {cards.map(({ label, value, detail, icon: Icon, tone }) => (
        <article key={label} className="panel p-4">
          <div className={`grid h-9 w-9 place-items-center rounded-xl ${tone}`}><Icon size={18} aria-hidden="true" /></div>
          <div className="mt-5 text-3xl font-black tracking-[-0.05em] text-[#1b3152]">{value}</div>
          <div className="mt-1 text-sm font-extrabold text-[#344866]">{label}</div>
          <p className="mt-1 text-[0.69rem] leading-5 text-[#748096]">{detail}</p>
        </article>
      ))}
    </section>
  );
}
