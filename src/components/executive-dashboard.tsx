"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Baby, CalendarDays, Database, MapPinned, PhoneOff, ShieldCheck, Sparkles, Target, Trophy, UsersRound } from "lucide-react";
import { computeDashboardAnalytics, formatMonth } from "@/lib/analytics";
import type { DashboardBundle, DashboardFilters, MapMetric, ZipStat } from "@/types/dashboard";
import { FilterBar } from "./filter-bar";
import { KpiCard } from "./kpi-card";
import { MarketMap } from "./market-map";
import { ZipTable } from "./zip-table";
import { CampaignChart, CampaignScorecard, MonthlyChart } from "./analysis-charts";
import { QualityPanel } from "./quality-panel";

const formatNumber = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: 0 });

function defaultFilters(bundle: DashboardBundle): DashboardFilters {
  return { monthStart: bundle.metadata.monthStart, monthEnd: bundle.metadata.monthEnd, facility: "all", ageBand: "5_13", campaign: "all", stage: "all", includeManual: false };
}

function LoadingState() {
  return <main className="grid min-h-screen place-items-center p-6"><div className="panel w-full max-w-lg p-8 text-center"><div className="mx-auto mb-4 h-11 w-11 animate-spin rounded-full border-4 border-[#dbe3ef] border-t-[#2855d9]" /><h1 className="text-lg font-extrabold">Preparing Austin market intelligence</h1><p className="muted mt-2 text-sm">Loading anonymized leads, ZIP geometry, and Census context.</p></div></main>;
}

function SelectedZipCard({ zip, benchmark }: { zip: ZipStat | null; benchmark: number }) {
  if (!zip) return <aside className="grid min-h-[520px] place-items-center rounded-[16px] bg-[#f6f8fb] p-6 text-center text-sm text-[#748096]">Select a ZIP on the map or ranked table.</aside>;
  const communityShare = zip.community.selectedSouthAsianShare;
  const actionColors = zip.action === "Grow coverage" ? "bg-[#e9edff] text-[#4155bb]" : zip.action === "Fix follow-up" ? "bg-[#fff0dc] text-[#a8610c]" : zip.action === "Defend & deepen" ? "bg-[#e2f5ef] text-[#08765f]" : "bg-[#eef1f5] text-[#68758a]";
  return <aside className="min-h-[520px] rounded-[16px] bg-[#f7f9fc] p-5"><div className="flex items-start justify-between gap-3"><div><div className="section-kicker">Selected ZIP</div><h3 className="mt-1 text-2xl font-black tracking-[-0.04em]">{zip.zipCode}</h3><p className="mt-0.5 text-sm text-[#69768b]">{zip.area}</p></div><span className={`rounded-full px-2.5 py-1.5 text-[0.67rem] font-extrabold ${actionColors}`}>{zip.action}</span></div><div className="my-5 grid grid-cols-2 gap-2.5">{[
    ["Target children", formatNumber(zip.targetChildren)], ["Unique leads", formatNumber(zip.uniqueLeads)],
    ["Positive intent", formatNumber(zip.positiveLeads)], ["Join signals", formatNumber(zip.joinedSignals)],
    ["Leads / 1k", zip.footprint?.toFixed(1) ?? "—"], ["Lead gap", formatNumber(zip.benchmarkGap)],
  ].map(([label, value]) => <div key={label} className="rounded-xl border border-[#e2e7ef] bg-white p-3"><div className="text-[0.64rem] font-bold uppercase tracking-[0.07em] text-[#7a8699]">{label}</div><div className="mt-1 text-lg font-black text-[#203554]">{value}</div></div>)}</div><div className="space-y-3 border-t border-[#dfe5ed] pt-4 text-xs leading-5 text-[#657188]"><div className="flex justify-between gap-3"><span>Nearest facility</span><strong className="text-right text-[#344866]">{zip.nearestFacilityId === "pflugerville" ? "Pflugerville" : "Leander"} · {zip.selectedDistance?.toFixed(1) ?? "—"} mi</strong></div><div className="flex justify-between gap-3"><span>Selected South Asian context</span><strong className="text-right text-[#344866]">{communityShare == null ? "Unavailable" : `${(100 * communityShare).toFixed(1)}% · ${formatNumber(zip.community.selectedSouthAsianEstimate)} ± ${formatNumber(zip.community.selectedSouthAsianMoe)}`} · {zip.community.confidence}</strong></div><div className="flex justify-between gap-3"><span>Benchmark footprint</span><strong className="text-right text-[#344866]">{benchmark.toFixed(1)} leads / 1k</strong></div></div><p className="mt-5 rounded-xl border border-[#dce4f1] bg-[#eef3ff] p-3 text-[0.70rem] leading-5 text-[#526482]">The lead gap is a directional benchmark scenario, not a demand forecast. Community estimates are aggregate and do not influence this ZIP&apos;s action label.</p></aside>;
}

export function ExecutiveDashboard() {
  const [bundle, setBundle] = useState<DashboardBundle | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filters, setFilters] = useState<DashboardFilters | null>(null);
  const [mapMetric, setMapMetric] = useState<MapMetric>("uniqueLeads");
  const [selectedZip, setSelectedZip] = useState<string | null>(null);

  useEffect(() => {
    fetch("/data/dashboard.json").then((response) => {
      if (!response.ok) throw new Error(`Dashboard data returned ${response.status}`);
      return response.json() as Promise<DashboardBundle>;
    }).then((data) => { setBundle(data); setFilters(defaultFilters(data)); }).catch((error: Error) => setLoadError(error.message));
  }, []);

  const analytics = useMemo(() => bundle && filters ? computeDashboardAnalytics(bundle, filters) : null, [bundle, filters]);

  if (loadError) return <main className="grid min-h-screen place-items-center p-6"><div className="panel max-w-lg p-8"><h1 className="text-xl font-black text-[#9b3d48]">Dashboard data could not be loaded</h1><p className="muted mt-2 text-sm">{loadError}</p><p className="mt-4 text-xs text-[#657188]">Run <code className="rounded bg-[#eef1f5] px-1.5 py-1">npm run data:build</code> and reload.</p></div></main>;
  if (!bundle || !filters || !analytics) return <LoadingState />;

  const topObserved = [...analytics.zipStats].sort((left, right) => right.uniqueLeads - left.uniqueLeads)[0];
  const activeSelectedZip = analytics.zipStats.some((zip) => zip.zipCode === selectedZip) ? selectedZip : topObserved?.zipCode ?? null;
  const selectedStat = analytics.zipStats.find((zip) => zip.zipCode === activeSelectedZip) ?? null;
  const topGrowth = analytics.zipStats.filter((zip) => zip.action === "Grow coverage").sort((left, right) => right.benchmarkGap - left.benchmarkGap)[0];
  const bestCampaign = analytics.campaigns.filter((campaign) => campaign.uniqueLeads >= 10).sort((left, right) => right.positiveRate - left.positiveRate || right.uniqueLeads - left.uniqueLeads)[0];
  const ageLabel = filters.ageBand === "5_13" ? "5–13" : filters.ageBand === "5_7" ? "5–7" : filters.ageBand === "8_10" ? "8–10" : "11–13";

  return <main>
    <header className="mb-5 bg-[#14213a] text-white"><div className="mx-auto flex w-[min(1540px,calc(100%-32px))] flex-col gap-6 py-7 lg:flex-row lg:items-center lg:justify-between"><div className="flex items-center gap-4"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-[#4f76ee] to-[#14a27f] text-2xl shadow-lg">🏏</div><div><div className="text-[0.68rem] font-extrabold uppercase tracking-[0.16em] text-[#8fb1ff]">Prime 22 Yards Austin</div><h1 className="mt-1 text-[clamp(1.45rem,3vw,2.15rem)] font-black tracking-[-0.04em]">Market intelligence dashboard</h1><p className="mt-1 text-xs text-[#aebbd0]">Leander + Pflugerville · recorded leads and ZIP-level market context</p></div></div><div className="flex flex-wrap gap-2 text-[0.70rem]"><span className="rounded-full border border-white/15 bg-white/8 px-3 py-1.5">{formatMonth(bundle.metadata.monthStart)} – {formatMonth(bundle.metadata.monthEnd)}</span><span className="flex items-center gap-1.5 rounded-full border border-[#4eebbd]/20 bg-[#0f5d51]/50 px-3 py-1.5 text-[#a9f1dd]"><ShieldCheck size={13} /> Aggregate & anonymized</span><a href="#data-quality" className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1.5 hover:bg-white/12"><Database size={13} /> Quality {bundle.quality.score}/100</a></div></div></header>
    <div className="dashboard-shell">
      <FilterBar bundle={bundle} filters={filters} onChange={setFilters} onReset={() => { setFilters(defaultFilters(bundle)); setMapMetric("uniqueLeads"); }} />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <KpiCard label="Unique leads" value={analytics.kpis.uniqueLeads.toLocaleString()} detail={`${analytics.kpis.leadEvents.toLocaleString()} lead events in selected view`} icon={UsersRound} />
        <KpiCard label="Positive intent" value={analytics.kpis.positiveLeads.toLocaleString()} detail="Interested, trial, joined, or explicit evidence" icon={Sparkles} tone="teal" />
        <KpiCard label="Join signals" value={analytics.kpis.joinedSignals.toLocaleString()} detail="Recorded evidence; not payment-confirmed conversion" icon={Trophy} tone="teal" />
        <KpiCard label="Unreachable only" value={analytics.kpis.unreachableOnly.toLocaleString()} detail="No positive signal in the selected view" icon={PhoneOff} tone="amber" />
        <KpiCard label="ZIP coverage" value={`${(100 * analytics.kpis.zipCoverage).toFixed(0)}%`} detail="Share of selected lead events with usable ZIP" icon={MapPinned} tone="slate" />
        <KpiCard label={`Children ${ageLabel}`} value={analytics.kpis.selectedAgePopulation.toLocaleString()} detail="2020 Census population in visible catchment ZIPs" icon={Baby} tone="slate" />
      </div>

      <section className="panel mb-5 overflow-hidden p-4 lg:p-5"><div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><div className="section-kicker">Geographic performance</div><h2 className="section-title mt-1">ZIP market map</h2><p className="muted mt-1 text-xs">Age filters change population and opportunity context. Historical lead ages are only known for {bundle.quality.exactAgeMatchedContacts} contacts.</p></div><div className="rounded-lg bg-[#fff5e6] px-3 py-2 text-[0.70rem] font-semibold text-[#855a1c]">Distances are straight-line, not drive time.</div></div><div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_330px]"><MarketMap bundle={bundle} zipStats={analytics.zipStats} metric={mapMetric} selectedZip={activeSelectedZip} onMetricChange={setMapMetric} onSelectZip={setSelectedZip} facility={filters.facility} /><SelectedZipCard zip={selectedStat} benchmark={analytics.benchmarkFootprint} /></div></section>

      <section className="mb-5 grid gap-4 lg:grid-cols-3"><article className="panel p-4"><div className="flex items-start gap-3"><div className="rounded-xl bg-[#eaf0ff] p-2 text-[#2855d9]"><Activity size={18} /></div><div><div className="text-[0.67rem] font-extrabold uppercase tracking-[0.08em] text-[#758196]">Highest lead density</div><div className="mt-1 text-lg font-black">{topObserved ? `${topObserved.zipCode} · ${topObserved.uniqueLeads} leads` : "No observed ZIP"}</div><p className="muted mt-1 text-xs">{topObserved?.area ?? "Adjust filters to view activity."}</p></div></div></article><article className="panel p-4"><div className="flex items-start gap-3"><div className="rounded-xl bg-[#eceaff] p-2 text-[#7357c6]"><Target size={18} /></div><div><div className="text-[0.67rem] font-extrabold uppercase tracking-[0.08em] text-[#758196]">Largest growth gap</div><div className="mt-1 text-lg font-black">{topGrowth ? `${topGrowth.zipCode} · ${topGrowth.benchmarkGap} leads` : "No growth ZIP flagged"}</div><p className="muted mt-1 text-xs">Directional gap to the market benchmark.</p></div></div></article><article className="panel p-4"><div className="flex items-start gap-3"><div className="rounded-xl bg-[#e3f6f1] p-2 text-[#0b8f72]"><CalendarDays size={18} /></div><div><div className="text-[0.67rem] font-extrabold uppercase tracking-[0.08em] text-[#758196]">Strongest qualified campaign</div><div className="mt-1 line-clamp-1 text-lg font-black">{bestCampaign?.campaign ?? "Insufficient sample"}</div><p className="muted mt-1 text-xs">{bestCampaign ? `${(100 * bestCampaign.positiveRate).toFixed(0)}% positive across ${bestCampaign.uniqueLeads} contacts` : "Requires at least 10 contacts."}</p></div></div></article></section>

      <section className="panel mb-5 p-4 lg:p-5"><div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><div className="section-kicker">Target analysis</div><h2 className="section-title mt-1">ZIP opportunity ranking</h2><p className="muted mt-1 text-xs">Transparent action labels combine target population, observed footprint, positive intent, and follow-up quality.</p></div><div className="text-right text-[0.68rem] text-[#748096]"><strong className="text-[#3e4f6a]">75th-percentile benchmark:</strong><br />{analytics.benchmarkFootprint.toFixed(1)} leads per 1,000 children 5–13</div></div><ZipTable zipStats={analytics.zipStats} selectedZip={activeSelectedZip} onSelectZip={setSelectedZip} /></section>

      <section className="mb-5 grid gap-5 xl:grid-cols-2"><article className="panel p-4 lg:p-5"><div className="section-kicker">Acquisition trend</div><h2 className="section-title mt-1">Leads by month</h2><p className="muted mt-1 text-xs">Unique contacts, positive intent, and recorded join evidence.</p><MonthlyChart data={analytics.monthly} /></article><article className="panel p-4 lg:p-5"><div className="section-kicker">Campaign mix</div><h2 className="section-title mt-1">Lead quality by campaign</h2><p className="muted mt-1 text-xs">Top campaigns by unique contacts, split by highest observed stage.</p><CampaignChart data={analytics.campaigns} /></article></section>

      <section className="panel mb-5 p-4 lg:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="section-kicker">Campaign decisions</div><h2 className="section-title mt-1">Campaign scorecard</h2></div><p className="max-w-xl text-right text-[0.70rem] leading-5 text-[#758196]">Lead quality only. Spend, impressions, clicks, and payment data are unavailable, so CPL, CAC, and ROAS are intentionally excluded.</p></div><CampaignScorecard data={analytics.campaigns} /></section>
      <QualityPanel bundle={bundle} />
      <footer className="mt-6 flex flex-col justify-between gap-2 px-2 text-[0.68rem] leading-5 text-[#778399] md:flex-row"><p>Generated {new Date(bundle.metadata.generatedAt).toLocaleString()} · {bundle.metadata.privacy}</p><p>2020 Census exact ages · 2020–2024 ACS community context · Census ZCTA geometry</p></footer>
    </div>
  </main>;
}
