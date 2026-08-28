import type {
  AudienceEstimate,
  AudienceId,
  CampaignBreakdown,
  CampaignPerformance,
  CampaignZipCell,
  DashboardAnalytics,
  DashboardBundle,
  DashboardFilters,
  DriveScope,
  LeadFact,
  ZipMarket,
  MarketScope,
  OutcomeFilter,
  PenetrationSummary,
  ZipOpportunity,
  ZipOutcome,
} from "@/types/dashboard";

const AUSTIN_LOCATIONS = new Set(["leander / austin", "pflugerville"]);
const ZIP_PATTERN = /^\d{5}$/;

interface ContactRollup {
  contactId: string;
  positive: boolean;
  joined: boolean;
  unreachable: boolean;
  negative: boolean;
  missingOnly: boolean;
  miscellaneousOnly: boolean;
}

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

const EMPTY_AUDIENCE: AudienceEstimate = {
  children: null,
  moe: null,
  confidence: null,
  reachableChildren: null,
};

/**
 * A ZIP's market size for one audience.
 *
 * Bundles built before audiences existed have no `audiences` key, so this falls
 * back to the full child population rather than reporting every ZIP as empty.
 */
export function audienceEstimate(market: ZipMarket, audience: AudienceId): AudienceEstimate {
  const estimate = market.audiences?.[audience];
  if (estimate) return estimate;
  if (audience !== "all") return EMPTY_AUDIENCE;
  return {
    children: market.children["5_13"],
    moe: market.childrenMoe,
    confidence: market.childrenConfidence,
    reachableChildren: market.reachableChildren,
  };
}

/**
 * Minimum audience population for a ZIP to help set par.
 *
 * Expressed as a share of the audience's own median ZIP so it means the same
 * thing whether the denominator is 157,000 children or 800. Capped at the
 * original 500 so behavior is unchanged for the full child population.
 */
export function audienceFloor(populations: number[]): number {
  const median = percentile(populations, 0.5);
  return Math.min(500, Math.max(25, Math.round(median * 0.35)));
}

export function isAustinFact(fact: LeadFact): boolean {
  return AUSTIN_LOCATIONS.has(fact.campaignLocation.trim().toLowerCase());
}

function rollupContacts(facts: LeadFact[]): Map<string, ContactRollup> {
  const contacts = new Map<string, ContactRollup>();
  for (const fact of facts) {
    const current = contacts.get(fact.contactId) ?? {
      contactId: fact.contactId,
      positive: false,
      joined: false,
      unreachable: false,
      negative: false,
      missingOnly: true,
      miscellaneousOnly: false,
    };
    current.positive ||= fact.positive;
    current.joined ||= fact.joinedSignal;
    current.unreachable ||= fact.stage === "Unreachable / pending";
    current.negative ||= fact.stage === "Negative / disqualified";
    current.missingOnly &&= fact.stage === "Status missing";
    current.miscellaneousOnly ||= fact.stage === "Miscellaneous";
    contacts.set(fact.contactId, current);
  }
  for (const contact of contacts.values()) {
    contact.miscellaneousOnly = contact.miscellaneousOnly
      && !contact.positive
      && !contact.unreachable
      && !contact.negative
      && !contact.missingOnly;
  }
  return contacts;
}

function matchesOutcome(contact: ContactRollup, outcome: OutcomeFilter): boolean {
  if (outcome === "all") return true;
  if (outcome === "positive") return contact.positive;
  if (outcome === "unreachable") return contact.unreachable && !contact.positive;
  if (outcome === "negative") return contact.negative && !contact.positive;
  if (outcome === "missing") return contact.missingOnly;
  return contact.miscellaneousOnly;
}

export function filterLeadFacts(facts: LeadFact[], filters: DashboardFilters): LeadFact[] {
  const scoped = facts.filter((fact) => {
    if (!isAustinFact(fact) || fact.manualEntry) return false;
    if (!fact.month || fact.month < filters.monthStart || fact.month > filters.monthEnd) return false;
    return filters.campaign === "all" || fact.campaign === filters.campaign;
  });
  if (filters.outcome === "all") return scoped;

  const contacts = rollupContacts(scoped);
  const includedContactIds = new Set(
    [...contacts.entries()]
      .filter(([, contact]) => matchesOutcome(contact, filters.outcome))
      .map(([contactId]) => contactId),
  );
  return scoped.filter((fact) => includedContactIds.has(fact.contactId));
}

function compareFacts(left: LeadFact, right: LeadFact): number {
  return left.month.localeCompare(right.month) || left.eventId.localeCompare(right.eventId);
}

/** Attribute every deduplicated contact to one workbook campaign and ZIP. */
export function attributedLeadFacts(facts: LeadFact[]): LeadFact[] {
  const grouped = new Map<string, LeadFact[]>();
  for (const fact of facts) {
    const rows = grouped.get(fact.contactId) ?? [];
    rows.push(fact);
    grouped.set(fact.contactId, rows);
  }
  return [...grouped.values()].map((rows) => {
    const ordered = [...rows].sort(compareFacts);
    return ordered.find((fact) => ZIP_PATTERN.test(fact.zipCode)) ?? ordered[0];
  });
}

function buildZipOutcomes(
  bundle: DashboardBundle,
  attributed: LeadFact[],
): { outcomes: ZipOutcome[]; cells: CampaignZipCell[] } {
  const mappedZipCodes = new Set(bundle.geometry.features.map((feature) => feature.properties.zipCode));
  const mapped = attributed.filter((fact) => mappedZipCodes.has(fact.zipCode));
  const marketLookup = new Map(bundle.zipMarkets.map((market) => [market.zipCode, market]));
  const byZip = new Map<string, LeadFact[]>();
  for (const fact of mapped) {
    const rows = byZip.get(fact.zipCode) ?? [];
    rows.push(fact);
    byZip.set(fact.zipCode, rows);
  }

  const outcomes: ZipOutcome[] = [...byZip.entries()].map(([zipCode, rows]) => {
    const campaignCounts = new Map<string, number>();
    for (const fact of rows) campaignCounts.set(fact.campaign, (campaignCounts.get(fact.campaign) ?? 0) + 1);
    const campaignBreakdown: CampaignBreakdown[] = [...campaignCounts.entries()]
      .map(([campaign, uniqueLeads]) => ({ campaign, uniqueLeads }))
      .sort((left, right) => right.uniqueLeads - left.uniqueLeads || left.campaign.localeCompare(right.campaign));
    return {
      zipCode,
      area: marketLookup.get(zipCode)?.area ?? "Austin area",
      uniqueLeads: rows.length,
      campaignBreakdown,
    };
  }).sort((left, right) => right.uniqueLeads - left.uniqueLeads || left.zipCode.localeCompare(right.zipCode));

  const cells = outcomes.flatMap((zip) => zip.campaignBreakdown.map((campaign) => ({
    campaign: campaign.campaign,
    zipCode: zip.zipCode,
    uniqueLeads: campaign.uniqueLeads,
  }))).sort((left, right) => right.uniqueLeads - left.uniqueLeads || left.campaign.localeCompare(right.campaign));

  return { outcomes, cells };
}

function numberOrZero(value: number | null | undefined): number {
  return value ?? 0;
}

function rate(numerator: number, denominator: number): number | null {
  return denominator ? numerator / denominator : null;
}

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function outcomeCounts(contactIds: string[], contacts: Map<string, ContactRollup>) {
  const rows = contactIds.map((contactId) => contacts.get(contactId)).filter(Boolean) as ContactRollup[];
  return {
    positiveLeads: rows.filter((contact) => contact.positive).length,
    joinSignals: rows.filter((contact) => contact.joined).length,
    unknownOutcomes: rows.filter((contact) => contact.missingOnly).length,
  };
}

function buildCampaignPerformance(attributed: LeadFact[], contacts: Map<string, ContactRollup>): CampaignPerformance[] {
  const byCampaign = new Map<string, LeadFact[]>();
  for (const fact of attributed) {
    const rows = byCampaign.get(fact.campaign) ?? [];
    rows.push(fact);
    byCampaign.set(fact.campaign, rows);
  }
  return [...byCampaign.entries()].map(([campaign, rows]) => {
    const uniqueLeads = rows.length;
    const outcomes = outcomeCounts(rows.map((row) => row.contactId), contacts);
    return {
      campaign,
      uniqueLeads,
      ...outcomes,
      positiveRate: rate(outcomes.positiveLeads, uniqueLeads),
      unknownRate: rate(outcomes.unknownOutcomes, uniqueLeads),
    };
  }).sort((left, right) => right.uniqueLeads - left.uniqueLeads || left.campaign.localeCompare(right.campaign));
}

function buildZipOpportunities(
  bundle: DashboardBundle,
  attributed: LeadFact[],
  contacts: Map<string, ContactRollup>,
  campaignBreakdowns: Map<string, CampaignBreakdown[]>,
  driveScope: DriveScope,
  audience: AudienceId,
): { rows: ZipOpportunity[]; benchmark: number } {
  const byZip = new Map<string, LeadFact[]>();
  for (const fact of attributed) {
    if (!/^\d{5}$/.test(fact.zipCode)) continue;
    const rows = byZip.get(fact.zipCode) ?? [];
    rows.push(fact);
    byZip.set(fact.zipCode, rows);
  }

  // Every routed ZIP stays in the ranking. Drive time is expressed as a weight
  // on market size rather than a cutoff, so a far ZIP is discounted but never
  // silently dropped along with the leads it produced.
  const scopeCeiling = driveScope === "catchment"
    ? bundle.metadata.catchmentMinutes
    : bundle.metadata.maxModeledMinutes;
  const modeled = bundle.zipMarkets.filter((market) =>
    market.nearestDriveMinutes !== null
    && market.nearestDriveMinutes <= scopeCeiling
    && audienceEstimate(market, audience).children !== null,
  );
  const initial = modeled.map((market) => {
    const rows = byZip.get(market.zipCode) ?? [];
    const uniqueLeads = rows.length;
    const outcomes = outcomeCounts(rows.map((row) => row.contactId), contacts);
    // Everything downstream -- penetration, par, opportunity score -- is measured
    // against the selected audience, so switching it re-ranks the board rather
    // than merely relabeling it.
    const estimate = audienceEstimate(market, audience);
    const youthPopulation = estimate.children;
    const reachableChildren = estimate.reachableChildren
      ?? Math.round(numberOrZero(youthPopulation) * market.driveWeight);
    return {
      market,
      uniqueLeads,
      outcomes,
      youthPopulation,
      reachableChildren,
      marketConfidence: estimate.confidence,
      penetration: youthPopulation && youthPopulation > 0 ? (1_000 * uniqueLeads) / youthPopulation : null,
    };
  });
  // The floor keeps tiny ZIPs from setting par with a freak rate. It was sized
  // for the full child population, so it scales with the audience -- a fixed 500
  // would leave no qualifying ZIP once a single detailed group is selected.
  const populationFloor = audienceFloor(initial.map((row) => numberOrZero(row.youthPopulation)));
  const observedPenetration = initial
    .filter((row) => row.uniqueLeads > 0 && numberOrZero(row.youthPopulation) >= populationFloor && row.penetration !== null)
    .map((row) => numberOrZero(row.penetration));
  const benchmark = percentile(observedPenetration, 0.75);
  const populationCeiling = Math.max(percentile(initial.map((row) => numberOrZero(row.reachableChildren)), 0.9), 1);
  const overallPositiveRate = rate(
    [...contacts.values()].filter((contact) => contact.positive).length,
    contacts.size,
  ) ?? 0;

  const rows: ZipOpportunity[] = initial.map(({ market, uniqueLeads, outcomes, youthPopulation, reachableChildren, marketConfidence, penetration }) => {
    // The gap is stated against reachable children, so it never promises leads
    // from families who would have to drive further than they are willing to.
    const expectedAtBenchmark = benchmark > 0
      ? (benchmark * numberOrZero(reachableChildren)) / 1_000
      : uniqueLeads;
    const opportunityGap = Math.max(0, Math.round(expectedAtBenchmark - uniqueLeads));
    // Drive time is folded into market size rather than kept as a separate
    // proximity term, which would double-count the same distance penalty.
    const marketSize = clamp(numberOrZero(reachableChildren) / populationCeiling);
    const penetrationGap = benchmark > 0 ? clamp(1 - numberOrZero(penetration) / benchmark) : Number(uniqueLeads === 0);
    const opportunityScore = Math.round(100 * (0.6 * marketSize + 0.4 * penetrationGap));
    const positiveRate = rate(outcomes.positiveLeads, uniqueLeads);
    const unknownRate = rate(outcomes.unknownOutcomes, uniqueLeads);
    // A ZIP that has never produced an enquiry is its own category. Previously it
    // fell through to "Monitor", which buried the clearest finding on the board
    // under the blandest available word.
    const atPar = benchmark > 0 && numberOrZero(penetration) >= benchmark;
    const bucket: ZipOpportunity["bucket"] = uniqueLeads === 0
      ? "neverReached"
      : atPar ? "stronghold" : "underPenetrated";

    let action: ZipOpportunity["action"];
    if (uniqueLeads === 0) action = "Never reached";
    else if (uniqueLeads >= 5 && numberOrZero(unknownRate) >= 0.3) action = "Fix follow-up";
    else if (atPar && numberOrZero(positiveRate) >= overallPositiveRate) action = "Defend & deepen";
    else action = "Grow coverage";

    return {
      zipCode: market.zipCode,
      area: market.area,
      uniqueLeads,
      campaignBreakdown: campaignBreakdowns.get(market.zipCode) ?? [],
      ...outcomes,
      positiveRate,
      unknownRate,
      youthPopulation,
      reachableChildren,
      marketConfidence,
      penetrationPerThousand: penetration,
      opportunityGap,
      opportunityScore,
      action,
      bucket,
      nearestFacilityId: market.nearestFacilityByDrive ?? market.nearestFacilityId,
      nearestFacilityMiles: market.nearestFacilityMiles,
      nearestDriveMinutes: market.nearestDriveMinutes,
      driveBand: market.driveBand,
    };
  }).sort((left, right) =>
    right.opportunityScore - left.opportunityScore
    || right.opportunityGap - left.opportunityGap
    || right.uniqueLeads - left.uniqueLeads
    || left.zipCode.localeCompare(right.zipCode),
  );
  return { rows, benchmark };
}

export function getAustinCampaigns(facts: LeadFact[]): string[] {
  return [...new Set(
    facts
      .filter((fact) => isAustinFact(fact) && !fact.manualEntry)
      .map((fact) => fact.campaign)
      .filter(Boolean),
  )].sort((left, right) => left.localeCompare(right));
}

/**
 * Collapse the ranking into the three numbers an executive is being asked to
 * decide on: where we are at par, where we are below it, and where we have
 * never appeared at all.
 */
function buildPenetrationSummary(
  bundle: DashboardBundle,
  rows: ZipOpportunity[],
  benchmark: number,
  driveScope: DriveScope,
): PenetrationSummary {
  const bucketOf = (bucket: ZipOpportunity["bucket"]) => {
    const members = rows.filter((row) => row.bucket === bucket);
    return {
      zipCount: members.length,
      children: members.reduce((total, row) => total + numberOrZero(row.youthPopulation), 0),
      uniqueLeads: members.reduce((total, row) => total + row.uniqueLeads, 0),
      leadGap: members.reduce((total, row) => total + row.opportunityGap, 0),
    };
  };
  const children = rows.reduce((total, row) => total + numberOrZero(row.youthPopulation), 0);
  const uniqueLeads = rows.reduce((total, row) => total + row.uniqueLeads, 0);
  const stronghold = bucketOf("stronghold");
  return {
    scopeMinutes: driveScope === "catchment"
      ? bundle.metadata.catchmentMinutes
      : bundle.metadata.maxModeledMinutes,
    zipCount: rows.length,
    children,
    uniqueLeads,
    // Stated per 1,000 children so it survives comparison against any single
    // ZIP's rate on the same screen.
    leadsPerThousand: children > 0 ? (1_000 * uniqueLeads) / children : null,
    benchmark,
    stronghold,
    underPenetrated: bucketOf("underPenetrated"),
    neverReached: bucketOf("neverReached"),
    strongholdLeadShare: rate(stronghold.uniqueLeads, uniqueLeads),
  };
}

/** Recompute band totals over the ZIPs actually present in the ranking. */
function scopeForRows(bundle: DashboardBundle, rows: ZipOpportunity[]): MarketScope {
  const marketLookup = new Map(bundle.zipMarkets.map((market) => [market.zipCode, market]));
  const bands = bundle.driveBands.map((band) => {
    const members = rows.filter((row) => row.driveBand === band.id);
    return {
      ...band,
      zipCount: members.length,
      children: members.reduce((total, row) => total + numberOrZero(row.youthPopulation), 0),
      reachableChildren: members.reduce((total, row) => total + numberOrZero(row.reachableChildren), 0),
    };
  });
  const withinCatchment = rows
    .filter((row) => {
      const minutes = marketLookup.get(row.zipCode)?.nearestDriveMinutes;
      return minutes !== null && minutes !== undefined && minutes <= bundle.metadata.catchmentMinutes;
    })
    .reduce((total, row) => total + numberOrZero(row.youthPopulation), 0);
  return {
    catchmentMinutes: bundle.metadata.catchmentMinutes,
    childrenWithinCatchment: withinCatchment,
    childrenAllBands: bands.reduce((total, band) => total + band.children, 0),
    reachableChildren: bands.reduce((total, band) => total + band.reachableChildren, 0),
    bands,
  };
}

export function computeDashboardAnalytics(
  bundle: DashboardBundle,
  filters: DashboardFilters,
): DashboardAnalytics {
  const facts = filterLeadFacts(bundle.leadFacts, filters);
  const attributed = attributedLeadFacts(facts);
  const contacts = rollupContacts(facts);
  const { outcomes, cells } = buildZipOutcomes(bundle, attributed);
  const campaignBreakdowns = new Map(outcomes.map((outcome) => [outcome.zipCode, outcome.campaignBreakdown]));
  const { rows: zipOpportunities, benchmark } = buildZipOpportunities(
    bundle,
    attributed,
    contacts,
    campaignBreakdowns,
    filters.driveScope,
    filters.audience,
  );
  const contactRows = [...contacts.values()];
  const mappedContacts = attributed.filter((fact) => /^\d{5}$/.test(fact.zipCode)).length;
  return {
    facts,
    kpis: {
      uniqueLeads: attributed.length,
      positiveLeads: contactRows.filter((contact) => contact.positive).length,
      joinSignals: contactRows.filter((contact) => contact.joined).length,
      unknownOutcomes: contactRows.filter((contact) => contact.missingOnly).length,
      zipCoverage: attributed.length ? mappedContacts / attributed.length : 0,
    },
    zipOpportunities,
    campaignPerformance: buildCampaignPerformance(attributed, contacts),
    zipOutcomes: outcomes,
    campaignZipCells: cells,
    campaigns: [...new Set(cells.map((cell) => cell.campaign))],
    zipCodes: outcomes.map((zip) => zip.zipCode),
    penetrationBenchmark: benchmark,
    scopeInView: scopeForRows(bundle, zipOpportunities),
    penetration: buildPenetrationSummary(bundle, zipOpportunities, benchmark, filters.driveScope),
  };
}

export function monthOptions(start: string, end: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(start) || !/^\d{4}-\d{2}$/.test(end) || start > end) return [];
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

export function formatMonth(value: string): string {
  if (!value) return "Unknown";
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}
