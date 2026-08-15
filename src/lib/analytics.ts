import type {
  CampaignMetric,
  DashboardAnalytics,
  DashboardBundle,
  DashboardFilters,
  LeadFact,
  MonthlyMetric,
  ZipAction,
  ZipMarket,
  ZipStat,
} from "@/types/dashboard";

const STAGE_PRIORITY: Record<string, number> = {
  Joined: 7,
  Trial: 6,
  Interested: 5,
  "Unreachable / pending": 4,
  "Negative / disqualified": 3,
  Miscellaneous: 2,
  "Status missing": 1,
};

interface ContactRollup {
  positive: boolean;
  joined: boolean;
  unreachable: boolean;
  negative: boolean;
  stage: string;
}

const numberOrZero = (value: number | null | undefined) => (Number.isFinite(value) ? Number(value) : 0);

export function percentile(values: number[], probability: number): number {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right);
  if (!sorted.length) return 0;
  if (sorted.length === 1) return sorted[0];
  const index = (sorted.length - 1) * probability;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

export const median = (values: number[]) => percentile(values, 0.5);

function contactRollups(facts: LeadFact[]): Map<string, ContactRollup> {
  const contacts = new Map<string, ContactRollup>();
  for (const fact of facts) {
    const current = contacts.get(fact.contactId) ?? {
      positive: false,
      joined: false,
      unreachable: false,
      negative: false,
      stage: "Status missing",
    };
    current.positive ||= fact.positive;
    current.joined ||= fact.joinedSignal;
    current.unreachable ||= fact.stage === "Unreachable / pending";
    current.negative ||= fact.stage === "Negative / disqualified";
    if ((STAGE_PRIORITY[fact.stage] ?? 0) > (STAGE_PRIORITY[current.stage] ?? 0)) current.stage = fact.stage;
    if (current.joined) current.stage = "Joined";
    else if (current.positive && (STAGE_PRIORITY[current.stage] ?? 0) < STAGE_PRIORITY.Interested) {
      current.stage = "Interested";
    }
    contacts.set(fact.contactId, current);
  }
  return contacts;
}

function matchesFacility(fact: LeadFact, facility: DashboardFilters["facility"]): boolean {
  if (facility === "all") return true;
  const location = fact.campaignLocation.toLowerCase();
  return facility === "pflugerville" ? location.includes("pflugerville") : location.includes("leander") || location.includes("austin");
}

export function filterLeadFacts(facts: LeadFact[], filters: DashboardFilters): LeadFact[] {
  return facts.filter((fact) => {
    if (!filters.includeManual && fact.manualEntry) return false;
    if (fact.month && (fact.month < filters.monthStart || fact.month > filters.monthEnd)) return false;
    if (filters.campaign !== "all" && fact.campaign !== filters.campaign) return false;
    if (filters.stage !== "all" && fact.stage !== filters.stage) return false;
    return matchesFacility(fact, filters.facility);
  });
}

function selectedMarketDistance(market: ZipMarket, filters: DashboardFilters): number | null {
  if (filters.facility === "all") return market.nearestFacilityMiles;
  return market.distances[filters.facility];
}

function marketIsVisible(market: ZipMarket, filters: DashboardFilters, observedZips: Set<string>, catchment: number) {
  const distance = selectedMarketDistance(market, filters);
  return (distance !== null && distance <= catchment) || observedZips.has(market.zipCode);
}

function buildZipStats(
  bundle: DashboardBundle,
  facts: LeadFact[],
  filters: DashboardFilters,
): { stats: ZipStat[]; benchmark: number } {
  const factsByZip = new Map<string, LeadFact[]>();
  for (const fact of facts) {
    if (!fact.zipCode) continue;
    const rows = factsByZip.get(fact.zipCode) ?? [];
    rows.push(fact);
    factsByZip.set(fact.zipCode, rows);
  }
  const observedZips = new Set(factsByZip.keys());
  const visibleMarkets = bundle.zipMarkets.filter((market) =>
    marketIsVisible(market, filters, observedZips, bundle.metadata.catchmentMiles),
  );

  const initial = visibleMarkets.map((market) => {
    const zipFacts = factsByZip.get(market.zipCode) ?? [];
    const contacts = contactRollups(zipFacts);
    const rollups = [...contacts.values()];
    const uniqueLeads = contacts.size;
    const positiveLeads = rollups.filter((contact) => contact.positive).length;
    const joinedSignals = rollups.filter((contact) => contact.joined).length;
    const unreachableOnly = rollups.filter((contact) => contact.unreachable && !contact.positive).length;
    const targetChildren = market.children[filters.ageBand];
    const childrenFiveToThirteen = market.children["5_13"];
    return {
      ...market,
      leadEvents: zipFacts.length,
      uniqueLeads,
      positiveLeads,
      joinedSignals,
      unreachableOnly,
      positiveRate: uniqueLeads ? positiveLeads / uniqueLeads : null,
      unreachableRate: uniqueLeads ? unreachableOnly / uniqueLeads : null,
      targetChildren,
      selectedChildDensity: market.childDensity[filters.ageBand],
      footprint:
        childrenFiveToThirteen && childrenFiveToThirteen > 0
          ? (1_000 * uniqueLeads) / childrenFiveToThirteen
          : null,
      benchmarkGap: 0,
      action: "Monitor" as ZipAction,
      selectedDistance: selectedMarketDistance(market, filters),
    } satisfies ZipStat;
  });

  const eligible = initial.filter(
    (zip) =>
      numberOrZero(zip.children["5_13"]) >= 500 &&
      zip.selectedDistance !== null &&
      zip.selectedDistance <= bundle.metadata.catchmentMiles &&
      zip.footprint !== null,
  );
  const observedEligible = eligible.filter((zip) => zip.uniqueLeads > 0);
  const benchmark = percentile(
    observedEligible.map((zip) => numberOrZero(zip.footprint)),
    0.75,
  );
  const populationMedian = median(eligible.map((zip) => numberOrZero(zip.targetChildren)));
  const footprintMedian = median(observedEligible.map((zip) => numberOrZero(zip.footprint)));
  const positiveMedian = median(
    eligible.filter((zip) => zip.uniqueLeads > 0).map((zip) => numberOrZero(zip.positiveRate)),
  );

  for (const zip of initial) {
    const potentialAtBenchmark = (benchmark * numberOrZero(zip.children["5_13"])) / 1_000;
    zip.benchmarkGap = zip.selectedDistance !== null && zip.selectedDistance <= bundle.metadata.catchmentMiles
      ? Math.max(0, Math.round(potentialAtBenchmark - zip.uniqueLeads))
      : 0;
    if (zip.uniqueLeads >= 5 && numberOrZero(zip.unreachableRate) >= 0.4) zip.action = "Fix follow-up";
    else if (zip.uniqueLeads >= 10 && numberOrZero(zip.positiveRate) >= positiveMedian) zip.action = "Defend & deepen";
    else if (
      numberOrZero(zip.targetChildren) >= populationMedian &&
      (zip.uniqueLeads === 0 || numberOrZero(zip.footprint) < footprintMedian)
    ) {
      zip.action = "Grow coverage";
    }
  }

  const actionOrder: Record<ZipAction, number> = {
    "Grow coverage": 0,
    "Fix follow-up": 1,
    "Defend & deepen": 2,
    Monitor: 3,
  };
  initial.sort(
    (left, right) =>
      actionOrder[left.action] - actionOrder[right.action] ||
      right.benchmarkGap - left.benchmarkGap ||
      numberOrZero(right.targetChildren) - numberOrZero(left.targetChildren),
  );
  return { stats: initial, benchmark };
}

function monthsBetween(start: string, end: string): string[] {
  if (!start || !end) return [];
  const [startYear, startMonth] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  const values: string[] = [];
  let year = startYear;
  let month = startMonth;
  while (year < endYear || (year === endYear && month <= endMonth)) {
    values.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return values;
}

function buildMonthly(facts: LeadFact[], filters: DashboardFilters): MonthlyMetric[] {
  const byMonth = new Map<string, LeadFact[]>();
  for (const fact of facts) {
    if (!fact.month) continue;
    const rows = byMonth.get(fact.month) ?? [];
    rows.push(fact);
    byMonth.set(fact.month, rows);
  }
  return monthsBetween(filters.monthStart, filters.monthEnd).map((month) => {
    const monthFacts = byMonth.get(month) ?? [];
    const contacts = [...contactRollups(monthFacts).values()];
    return {
      month,
      leadEvents: monthFacts.length,
      uniqueLeads: contacts.length,
      positiveLeads: contacts.filter((contact) => contact.positive).length,
      joinedSignals: contacts.filter((contact) => contact.joined).length,
    };
  });
}

function buildCampaigns(facts: LeadFact[]): CampaignMetric[] {
  const grouped = new Map<string, LeadFact[]>();
  for (const fact of facts) {
    const rows = grouped.get(fact.campaign) ?? [];
    rows.push(fact);
    grouped.set(fact.campaign, rows);
  }
  const metrics = [...grouped].map(([campaign, campaignFacts]) => {
    const contacts = [...contactRollups(campaignFacts).values()];
    const stageCounts: Record<string, number> = {};
    for (const contact of contacts) stageCounts[contact.stage] = (stageCounts[contact.stage] ?? 0) + 1;
    const positiveLeads = contacts.filter((contact) => contact.positive).length;
    const joinedSignals = contacts.filter((contact) => contact.joined).length;
    const unreachableOnly = contacts.filter((contact) => contact.unreachable && !contact.positive).length;
    const negativeOnly = contacts.filter((contact) => contact.negative && !contact.positive).length;
    return {
      campaign,
      offer: campaignFacts[0]?.offer ?? "Other",
      location: campaignFacts[0]?.campaignLocation ?? "Unspecified",
      leadEvents: campaignFacts.length,
      uniqueLeads: contacts.length,
      positiveLeads,
      joinedSignals,
      unreachableOnly,
      negativeOnly,
      positiveRate: contacts.length ? positiveLeads / contacts.length : 0,
      statusCompleteness:
        campaignFacts.length > 0
          ? campaignFacts.filter((fact) => fact.stage !== "Status missing").length / campaignFacts.length
          : 0,
      zipCompleteness:
        campaignFacts.length > 0
          ? campaignFacts.filter((fact) => Boolean(fact.zipCode)).length / campaignFacts.length
          : 0,
      stageCounts,
    } satisfies CampaignMetric;
  });
  return metrics.sort((left, right) => right.uniqueLeads - left.uniqueLeads || left.campaign.localeCompare(right.campaign));
}

export function computeDashboardAnalytics(
  bundle: DashboardBundle,
  filters: DashboardFilters,
): DashboardAnalytics {
  const facts = filterLeadFacts(bundle.leadFacts, filters);
  const contacts = [...contactRollups(facts).values()];
  const { stats: zipStats, benchmark } = buildZipStats(bundle, facts, filters);
  return {
    facts,
    zipStats,
    monthly: buildMonthly(facts, filters),
    campaigns: buildCampaigns(facts),
    benchmarkFootprint: benchmark,
    kpis: {
      leadEvents: facts.length,
      uniqueLeads: contacts.length,
      positiveLeads: contacts.filter((contact) => contact.positive).length,
      joinedSignals: contacts.filter((contact) => contact.joined).length,
      unreachableOnly: contacts.filter((contact) => contact.unreachable && !contact.positive).length,
      zipCoverage: facts.length ? facts.filter((fact) => Boolean(fact.zipCode)).length / facts.length : 0,
      selectedAgePopulation: zipStats.reduce((sum, zip) => sum + numberOrZero(zip.targetChildren), 0),
    },
  };
}

export function formatMonth(value: string): string {
  if (!value) return "Unknown";
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}
