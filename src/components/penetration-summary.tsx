import { CircleSlash, Target, TrendingUp, Users } from "lucide-react";
import type { Audience, PenetrationBucket, PenetrationSummary } from "@/types/dashboard";

const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

function count(value: number): string {
  return value.toLocaleString("en-US");
}

/**
 * The four numbers that answer the question the meeting was called for: how big
 * is the reachable market, how much of it do we touch, how concentrated is that
 * touch, and how much of it have we never touched at all.
 *
 * This deliberately replaces a funnel-shaped KPI row. Lead counts and outcome
 * quality are real, but they answer a different question and now sit lower on
 * the page where they read as detail rather than as the headline.
 */
export function PenetrationSummaryBand({
  summary,
  onSelectBucket,
  activeBucket,
  audience,
}: {
  summary: PenetrationSummary;
  onSelectBucket: (bucket: PenetrationBucket) => void;
  activeBucket: PenetrationBucket | "all";
  audience: Audience;
}) {
  const cards = [
    {
      key: "market" as const,
      bucket: null,
      icon: Users,
      value: count(summary.children),
      label: `${audience.shortLabel} within reach`,
      detail: `${audience.label}, ages 5–13, across ${summary.zipCount} ZIPs inside ${Math.round(summary.scopeMinutes)} minutes' drive`,
      tone: "bg-[#eaf0ff] text-[#2855d9]",
    },
    {
      key: "reach" as const,
      bucket: null,
      icon: Target,
      value: summary.leadsPerThousand == null ? "—" : summary.leadsPerThousand.toFixed(1),
      label: `Leads per 1,000 ${audience.shortLabel.toLowerCase()}`,
      detail: `${count(summary.uniqueLeads)} family enquiries from that population in total`,
      tone: "bg-[#e3f6f1] text-[#0b8f72]",
    },
    {
      key: "stronghold" as const,
      bucket: "stronghold" as PenetrationBucket,
      icon: TrendingUp,
      value: summary.strongholdLeadShare == null ? "—" : percent.format(summary.strongholdLeadShare),
      label: "Comes from our strongholds",
      detail: `${summary.stronghold.zipCount} of ${summary.zipCount} ZIPs produce ${count(summary.stronghold.uniqueLeads)} of ${count(summary.uniqueLeads)} leads`,
      tone: "bg-[#e8f7ef] text-[#16845f]",
    },
    {
      key: "never" as const,
      bucket: "neverReached" as PenetrationBucket,
      icon: CircleSlash,
      value: count(summary.neverReached.children),
      label: "Children we have never reached",
      detail: `${summary.neverReached.zipCount} ZIPs inside the catchment with zero enquiries, ever`,
      tone: "bg-[#fdeceb] text-[#b4413c]",
    },
  ];

  return (
    <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Market penetration summary">
      {cards.map(({ key, bucket, icon: Icon, value, label, detail, tone }) => {
        const interactive = bucket !== null;
        const active = interactive && activeBucket === bucket;
        return (
          <article
            key={key}
            className={`panel p-4 text-left transition ${interactive ? "cursor-pointer hover:border-[#c3d0e8]" : ""} ${active ? "!border-[#2855d9] ring-1 ring-[#2855d9]" : ""}`}
            {...(interactive
              ? {
                  role: "button",
                  tabIndex: 0,
                  "aria-pressed": active,
                  onClick: () => onSelectBucket(bucket),
                  onKeyDown: (event: React.KeyboardEvent) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelectBucket(bucket);
                    }
                  },
                }
              : {})}
          >
            <div className={`grid h-9 w-9 place-items-center rounded-xl ${tone}`}><Icon size={18} aria-hidden="true" /></div>
            <div className="mt-5 text-3xl font-black tracking-[-0.05em] text-[#1b3152]">{value}</div>
            <div className="mt-1 text-sm font-extrabold text-[#344866]">{label}</div>
            <p className="mt-1 text-[0.69rem] leading-5 text-[#748096]">{detail}</p>
          </article>
        );
      })}
    </section>
  );
}
