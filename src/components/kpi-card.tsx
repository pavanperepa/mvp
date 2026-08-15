import type { LucideIcon } from "lucide-react";

export function KpiCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "blue",
}: {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone?: "blue" | "teal" | "amber" | "slate";
}) {
  const tones = {
    blue: "bg-[#eaf0ff] text-[#2855d9]",
    teal: "bg-[#e3f6f1] text-[#0b8f72]",
    amber: "bg-[#fff2dc] text-[#bd7413]",
    slate: "bg-[#edf1f5] text-[#53617a]",
  };
  return (
    <article className="panel min-w-0 p-4">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className={`grid h-9 w-9 place-items-center rounded-xl ${tones[tone]}`}><Icon size={18} strokeWidth={2.2} /></div>
        <span className="max-w-[70%] text-right text-[0.66rem] font-bold uppercase tracking-[0.08em] text-[#748096]">{label}</span>
      </div>
      <div className="truncate text-[1.65rem] font-extrabold tracking-[-0.04em] text-[#14213a]">{value}</div>
      <p className="mt-1 min-h-8 text-[0.72rem] leading-4 text-[#718096]">{detail}</p>
    </article>
  );
}
