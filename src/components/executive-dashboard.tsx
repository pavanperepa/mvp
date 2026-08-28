"use client";

import { useEffect, useMemo, useState } from "react";
import { MapPin, ShieldCheck, Target } from "lucide-react";
import { motion } from "motion/react";
import { computeDashboardAnalytics, formatMonth } from "@/lib/analytics";
import type {
  Audience,
  DashboardBundle,
  DashboardFilters,
  MapMetric,
  PenetrationBucket,
  ZipOpportunity,
} from "@/types/dashboard";
import { CampaignAppendix } from "./campaign-appendix";
import { DataQualitySummary } from "./data-quality-summary";
import { ExecutiveSummary } from "./executive-summary";
import { FilterBar } from "./filter-bar";
import { HowToRead } from "./how-to-read";
import { MarketMap } from "./market-map";
import { MarketScopePanel } from "./market-scope";
import { OpportunityTable } from "./opportunity-table";
import { PenetrationSummaryBand } from "./penetration-summary";
import { ReadThisFirst } from "./read-this-first";

type BucketTab = PenetrationBucket | "all";

function defaultFilters(bundle: DashboardBundle): DashboardFilters {
  return {
    monthStart: bundle.metadata.monthStart,
    monthEnd: bundle.metadata.monthEnd,
    campaign: "all",
    outcome: "all",
    // The catchment, not the modeled maximum: including 45-minute ZIPs by
    // default dilutes every ratio on the page with families who will not drive.
    driveScope: "catchment",
    // The cricket-affinity market, not every child in the catchment. Registrations
    // are almost entirely South Asian families, so the full child population is a
    // denominator the business has never actually sold into.
    audience: bundle.metadata.defaultAudience ?? "cricket",
  };
}

function number(value: number | null, digits = 0): string {
  return value == null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

function LoadingState() {
  return (
    <main className="dashboard-shell py-8" aria-label="Loading Austin market dashboard">
      <div className="mb-5 h-28 animate-pulse rounded-[22px] bg-[#182641]" />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="h-44 animate-pulse rounded-[18px] bg-[#eef2f7]" />)}</div>
      <div className="panel h-[560px] animate-pulse bg-[#eef2f7]" />
    </main>
  );
}

function SelectedZipCard({ zip, benchmark, audience }: { zip: ZipOpportunity | null; benchmark: number; audience: Audience }) {
  if (!zip) {
    return (
      <aside className="grid min-h-[520px] place-items-center rounded-[16px] bg-[#f7f9fc] p-8 text-center">
        <div><MapPin className="mx-auto text-[#9aa7ba]" size={28} /><h3 className="mt-3 text-base font-extrabold text-[#344866]">No ZIP selected</h3><p className="mt-1 max-w-52 text-xs leading-5 text-[#748096]">Choose a ZIP on the map or in the ranking.</p></div>
      </aside>
    );
  }
  const metrics = [
    [`${audience.shortLabel} 5–13`, number(zip.youthPopulation)],
    ["Reachable children", number(zip.reachableChildren)],
    ["Family enquiries", number(zip.uniqueLeads)],
    ["Positive intent", number(zip.positiveLeads)],
    ["Outcome unknown", number(zip.unknownOutcomes)],
    ["Opportunity score", number(zip.opportunityScore)],
  ] as const;
  const actionTone = zip.action === "Never reached" ? "bg-[#fdeceb] text-[#b4413c]"
    : zip.action === "Grow coverage" ? "bg-[#e9edff] text-[#4155bb]"
    : zip.action === "Fix follow-up" ? "bg-[#fff0dc] text-[#a8610c]"
    : "bg-[#e2f5ef] text-[#08765f]";
  return (
    <motion.aside key={zip.zipCode} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} className="min-h-[520px] rounded-[16px] bg-[#f7f9fc] p-5" aria-label={`Selected ZIP ${zip.zipCode}`}>
      <div className="flex items-start justify-between gap-3">
        <div><div className="section-kicker">Selected ZIP</div><h3 className="mt-1 text-3xl font-black tracking-[-0.05em]">{zip.zipCode}</h3><p className="mt-0.5 text-sm text-[#69768b]">{zip.area}</p></div>
        <span className={`rounded-full px-2.5 py-1.5 text-[0.67rem] font-extrabold ${actionTone}`}>{zip.action}</span>
      </div>
      <div className="my-5 grid grid-cols-2 gap-2.5">{metrics.map(([label, value]) => <div key={label} className="rounded-xl border border-[#e2e7ef] bg-white p-3"><div className="text-[0.62rem] font-bold uppercase tracking-[0.06em] text-[#7a8699]">{label}</div><div className="mt-1 text-lg font-black text-[#203554]">{value}</div></div>)}</div>
      <div className="space-y-3 border-t border-[#dfe5ed] pt-4 text-xs leading-5 text-[#657188]">
        <div className="flex justify-between gap-3"><span>Nearest facility</span><strong className="text-right text-[#344866]">{zip.nearestFacilityId === "pflugerville" ? "Pflugerville" : "Leander"}</strong></div>
        <div className="flex justify-between gap-3"><span>Drive time</span><strong className="text-right text-[#344866]">{zip.nearestDriveMinutes == null ? "Not routed" : `${Math.round(zip.nearestDriveMinutes)} min`} · {number(zip.nearestFacilityMiles, 1)} mi</strong></div>
        <div className="flex justify-between gap-3"><span>Leads to reach par</span><strong className="text-right text-[#344866]">{zip.opportunityGap.toLocaleString()}</strong></div>
        <div className="flex justify-between gap-3"><span>Leads / 1k children</span><strong className="text-right text-[#344866]">{number(zip.penetrationPerThousand, 1)}</strong></div>
        <div className="flex justify-between gap-3"><span>Our par</span><strong className="text-right text-[#344866]">{benchmark.toFixed(1)} leads / 1k</strong></div>
      </div>
      <p className="mt-5 rounded-xl border border-[#dce4f1] bg-[#eef3ff] p-3 text-[0.69rem] leading-5 text-[#526482]">Score = 60% reachable market size + 40% penetration gap. Reachable size already discounts drive time, so distance is not counted twice. Demographic ancestry does not affect the score.</p>
    </motion.aside>
  );
}

export function ExecutiveDashboard() {
  const [bundle, setBundle] = useState<DashboardBundle | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filters, setFilters] = useState<DashboardFilters | null>(null);
  const [selectedZip, setSelectedZip] = useState<string | null>(null);
  const [mapMetric, setMapMetric] = useState<MapMetric>("penetration");
  const [bucket, setBucket] = useState<BucketTab>("all");

  useEffect(() => {
    fetch("/data/dashboard.json")
      .then((response) => {
        if (!response.ok) throw new Error(`Dashboard data returned ${response.status}`);
        return response.json() as Promise<DashboardBundle>;
      })
      .then((data) => { setBundle(data); setFilters(defaultFilters(data)); })
      .catch((error: Error) => setLoadError(error.message));
  }, []);

  const analytics = useMemo(() => bundle && filters ? computeDashboardAnalytics(bundle, filters) : null, [bundle, filters]);

  if (loadError) return <main className="grid min-h-screen place-items-center p-6"><div className="panel max-w-lg p-8"><h1 className="text-xl font-black text-[#9b3d48]">Dashboard data could not be loaded</h1><p className="muted mt-2 text-sm">{loadError}</p><p className="mt-4 text-xs text-[#657188]">Run <code className="rounded bg-[#eef1f5] px-1.5 py-1">npm run data:build</code> and reload.</p></div></main>;
  if (!bundle || !filters || !analytics) return <LoadingState />;

  const activeSelectedZip = analytics.zipOpportunities.some((zip) => zip.zipCode === selectedZip)
    ? selectedZip
    : analytics.zipOpportunities[0]?.zipCode ?? null;
  const selectedOpportunity = analytics.zipOpportunities.find((zip) => zip.zipCode === activeSelectedZip) ?? null;
  const reset = () => { setFilters(defaultFilters(bundle)); setSelectedZip(null); setMapMetric("penetration"); setBucket("all"); };
  const scopeMinutes = Math.round(analytics.penetration.scopeMinutes);
  // Falls back to a generic label so a bundle built before audiences existed
  // still renders sensible copy instead of "undefined children".
  const audience: Audience = bundle.audiences?.find((item) => item.id === filters.audience)
    ?? { id: filters.audience, label: "All children 5-13", shortLabel: "children", description: "" };

  return (
    <main>
      <header className="mb-5 overflow-hidden bg-[#14213a] text-white">
        <div className="mx-auto flex w-[min(1540px,calc(100%-32px))] flex-col gap-6 py-7 lg:flex-row lg:items-center lg:justify-between">
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            <div className="text-[0.68rem] font-extrabold uppercase tracking-[0.16em] text-[#8fb1ff]">Prime 22 Yards Austin</div>
            <h1 className="mt-1 text-[clamp(1.55rem,3vw,2.35rem)] font-black tracking-[-0.045em]">How much of our market are we actually reaching?</h1>
            <p className="mt-1 text-xs text-[#aebbd0]">Leander + Pflugerville · family enquiries against the cricket-playing families who live within driving distance</p>
          </motion.div>
          <motion.div initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} className="flex flex-wrap items-center gap-2 text-[0.72rem]">
            <span className="rounded-full border border-white/15 bg-white/8 px-3 py-2">{formatMonth(filters.monthStart)} – {formatMonth(filters.monthEnd)}</span>
            <span className="rounded-full border border-white/15 bg-white/8 px-3 py-2">Within {scopeMinutes} min drive</span>
            <span className="flex items-center gap-1.5 rounded-full border border-[#4eebbd]/20 bg-[#0f5d51]/50 px-3 py-2 text-[#a9f1dd]"><ShieldCheck size={13} /> Anonymized</span>
          </motion.div>
        </div>
      </header>

      <div className="dashboard-shell">
        <ReadThisFirst bundle={bundle} kpis={analytics.kpis} audience={audience} marketChildren={analytics.penetration.children} />

        <FilterBar bundle={bundle} filters={filters} onChange={(next) => { setFilters(next); setSelectedZip(null); }} onReset={reset} />

        <PenetrationSummaryBand
          audience={audience}
          summary={analytics.penetration}
          activeBucket={bucket}
          onSelectBucket={(next) => setBucket((current) => (current === next ? "all" : next))}
        />

        <MarketScopePanel scope={analytics.scopeInView} driveTimeNote={bundle.metadata.driveTimeSource} audience={audience} />

        <section className="panel mb-5 overflow-hidden p-4 lg:p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><div className="section-kicker">Market penetration</div><h2 className="section-title mt-1">Where our families come from — and where they don&apos;t</h2><p className="muted mt-1 text-xs">ZIPs within {scopeMinutes} minutes&apos; drive of a facility. Red ZIPs have never produced a single enquiry.</p></div>
            <span className="flex items-center gap-2 rounded-full bg-[#eef3ff] px-3 py-1.5 text-[0.69rem] font-bold text-[#5266b5]"><Target size={14} /> No ancestry-based scoring</span>
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_350px]">
            <MarketMap bundle={bundle} rows={analytics.zipOpportunities} metric={mapMetric} selectedZip={activeSelectedZip} onMetricChange={setMapMetric} onSelectZip={setSelectedZip} />
            <SelectedZipCard zip={selectedOpportunity} benchmark={analytics.penetrationBenchmark} audience={audience} />
          </div>
        </section>

        <section className="panel mb-5 p-4 lg:p-5">
          <div className="mb-4"><div className="section-kicker">Where to act next</div><h2 className="section-title mt-1">ZIP opportunity ranking</h2></div>
          <OpportunityTable
            audience={audience}
            rows={analytics.zipOpportunities}
            selectedZip={activeSelectedZip}
            onSelectZip={setSelectedZip}
            bucket={bucket}
            onBucketChange={setBucket}
            benchmark={analytics.penetrationBenchmark}
          />
        </section>

        <section className="mb-5">
          <div className="mb-3 px-1">
            <div className="section-kicker">Lead quality</div>
            <h2 className="section-title mt-1">What happened to the enquiries we did get</h2>
            {/* Reconciles the two lead totals on this page before anyone has to ask
                why the headline figure is smaller than the count below it. */}
            <p className="muted mt-1 text-xs">
              {analytics.kpis.uniqueLeads.toLocaleString()} deduplicated enquiries in the selected period.
              The {analytics.penetration.uniqueLeads.toLocaleString()} used in the penetration figures above are
              those that carry a ZIP inside the {scopeMinutes}-minute catchment; the remainder either have no
              usable ZIP or came from further away.
            </p>
          </div>
          <ExecutiveSummary kpis={analytics.kpis} />
          <DataQualitySummary kpis={analytics.kpis} />
        </section>

        <HowToRead bundle={bundle} />

        <CampaignAppendix
          rows={analytics.campaignPerformance}
          cells={analytics.campaignZipCells}
          selectedZip={activeSelectedZip}
          onCellSelect={(campaign, zipCode) => { setFilters({ ...filters, campaign }); setSelectedZip(zipCode); }}
        />

        <footer className="mt-6 flex flex-col justify-between gap-2 px-2 text-[0.68rem] leading-5 text-[#778399] md:flex-row">
          <p>Generated {new Date(bundle.metadata.generatedAt).toLocaleString()} · {bundle.metadata.privacy}</p>
          <p>{bundle.metadata.ageRelease} · {bundle.metadata.ageProjectionNote} · Join signals are not payment-confirmed enrolments</p>
        </footer>
      </div>
    </main>
  );
}
