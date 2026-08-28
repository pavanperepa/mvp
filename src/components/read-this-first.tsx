import { CalendarRange, Car, Database, MapPinned, ShieldCheck, Target, UserRound } from "lucide-react";
import { formatMonth } from "@/lib/analytics";
import type { Audience, DashboardBundle, ExecutiveKpis } from "@/types/dashboard";

const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

/**
 * Everything a first-time viewer would otherwise have to interrupt to ask.
 *
 * This sits above the numbers rather than in a footnote on purpose: each item
 * here is a question that was actually asked of an earlier draft, and the two
 * coverage gaps are stated before anyone can discover them.
 */
export function ReadThisFirst({
  bundle,
  kpis,
  audience,
  marketChildren,
}: {
  bundle: DashboardBundle;
  kpis: ExecutiveKpis;
  audience: Audience;
  marketChildren: number;
}) {
  const unknownRate = kpis.uniqueLeads ? kpis.unknownOutcomes / kpis.uniqueLeads : 0;
  const notes = [
    {
      icon: UserRound,
      title: "A lead is one family enquiry",
      body: "Deduplicated by phone or email from the registration workbook. It is not an enrolment and it is not payment-confirmed — we have no payment data.",
    },
    {
      icon: CalendarRange,
      title: `${formatMonth(bundle.metadata.monthStart)} – ${formatMonth(bundle.metadata.monthEnd)}`,
      body: "The full workbook history for both sites. The closing month is partial, so treat its dip as incomplete rather than as decline.",
    },
    {
      icon: Database,
      title: "Two different sources, on purpose",
      body: "Leads come from the workbook. Child population comes from the Census. A ZIP we have never reached has no workbook rows at all — without the Census list it would be invisible.",
    },
    {
      icon: Car,
      title: `${Math.round(bundle.metadata.catchmentMinutes)} minutes, driven — not miles`,
      body: "Families will not travel further, and around these two sites miles and minutes disagree sharply. Times are free-flow, so real evening trips are longer than shown.",
    },
    {
      icon: MapPinned,
      title: "Two gaps we already know about",
      body: `${percent.format(1 - kpis.zipCoverage)} of leads have no usable ZIP and ${percent.format(unknownRate)} have no recorded outcome. The map is drawn on the rest, so every count here is a floor.`,
    },
    {
      icon: Target,
      title: `The market is ${marketChildren.toLocaleString("en-US")}, not every child`,
      body: `Every registration on record is from a cricket-nation family, so the full child population is a market we have never sold into. Market size, penetration and rank are all measured against ${audience.label.toLowerCase()}; switch the audience filter to see any other slice, including all children.`,
    },
    {
      icon: ShieldCheck,
      title: "Audiences size markets, never label people",
      body: "Audience counts are aggregate Census estimates per ZIP, used to decide where to advertise. No lead is classified by background, and nothing on this page identifies an individual family. Small groups in a single ZIP carry wide margins and are flagged in the ranking.",
    },
  ] as const;

  return (
    <section className="panel mb-5 p-4 lg:p-5" aria-label="Read this first">
      <div className="mb-4">
        <div className="section-kicker">Read this first</div>
        <h2 className="section-title mt-1">What these numbers are, and what they are not</h2>
      </div>
      <div className="grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
        {notes.map(({ icon: Icon, title, body }) => (
          <div key={title} className="flex items-start gap-3">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#eef3ff] text-[#3d5bc4]">
              <Icon size={16} aria-hidden="true" />
            </span>
            <div>
              <div className="text-[0.82rem] font-extrabold leading-5 text-[#28405f]">{title}</div>
              <p className="mt-1 text-[0.72rem] leading-5 text-[#6b7789]">{body}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
