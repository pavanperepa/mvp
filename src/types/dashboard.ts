export type AgeBand = "5_13" | "5_7" | "8_10" | "11_13";
export type OutcomeFilter = "all" | "positive" | "unreachable" | "negative" | "missing" | "miscellaneous";
export type MapMetric = "uniqueLeads" | "penetration" | "opportunity";
export type DriveBand = "core" | "comfortable" | "stretch" | "outside" | "unknown";
export type OpportunityAction = "Never reached" | "Grow coverage" | "Fix follow-up" | "Defend & deepen";

/**
 * The three states an executive is asked to act on: ZIPs performing at or above
 * our own par, ZIPs producing leads below it, and ZIPs that have never produced
 * a single enquiry. The third only exists because the ZIP universe comes from
 * the Census, not the workbook -- a ZIP with no leads has no workbook rows.
 */
export type PenetrationBucket = "stronghold" | "underPenetrated" | "neverReached";

/** Whether the ranking covers the 30-minute catchment or every routed ZIP. */
export type DriveScope = "catchment" | "modeled";

/**
 * Which slice of the child population counts as the market.
 *
 * Registrations are almost entirely South Asian families, so "all" overstates
 * the reachable market by more than an order of magnitude and is kept only as a
 * comparison baseline.
 */
export type AudienceId =
  | "cricket"
  | "southAsian"
  | "indian"
  | "pakistani"
  | "bangladeshi"
  | "sriLankan"
  | "otherCricketNations"
  | "all";

export interface Audience {
  id: AudienceId;
  label: string;
  shortLabel: string;
  description: string;
}

/** One audience's market size in one ZIP, with its own uncertainty. */
export interface AudienceEstimate {
  children: number | null;
  moe: number | null;
  confidence: string | null;
  /** Children weighted by the ZIP's drive-time band. */
  reachableChildren: number | null;
}

export interface DashboardFilters {
  monthStart: string;
  monthEnd: string;
  campaign: string;
  outcome: OutcomeFilter;
  driveScope: DriveScope;
  audience: AudienceId;
}

export interface Facility {
  id: "leander" | "pflugerville";
  name: string;
  shortName: string;
  address: string;
  latitude: number;
  longitude: number;
}

export interface LeadFact {
  eventId: string;
  contactId: string;
  month: string;
  zipCode: string;
  campaign: string;
  campaignLocation: string;
  offer: string;
  stage: string;
  positive: boolean;
  joinedSignal: boolean;
  noAnswerSignal: boolean;
  hasWhatsappActivity: boolean;
  manualEntry: boolean;
  knownAgeBands: string[];
  unvalidatedPflugervilleAgeLabels: string[];
}

export interface ZipMarket {
  zipCode: string;
  area: string;
  latitude: number | null;
  longitude: number | null;
  landSquareMiles: number | null;
  totalPopulation: number | null;
  children: Record<AgeBand, number | null>;
  childrenMoe: number | null;
  childrenConfidence: string | null;
  /** Market size per selectable audience; the denominator follows the filter. */
  audiences: Record<AudienceId, AudienceEstimate>;
  /** Children 5-13 weighted by the ZIP's drive-time band. */
  reachableChildren: number | null;
  childDensity: Record<AgeBand, number | null>;
  community: {
    asianIndianEstimate: number | null;
    asianIndianMoe: number | null;
    asianIndianShare: number | null;
    selectedSouthAsianEstimate: number | null;
    selectedSouthAsianMoe: number | null;
    selectedSouthAsianShare: number | null;
    confidence: string;
  };
  distances: Record<"leander" | "pflugerville", number | null>;
  nearestFacilityId: "leander" | "pflugerville" | null;
  nearestFacilityMiles: number | null;
  driveMinutes: Record<"leander" | "pflugerville", number | null>;
  nearestDriveMinutes: number | null;
  nearestFacilityByDrive: "leander" | "pflugerville" | null;
  driveBand: DriveBand;
  driveWeight: number;
}

export interface DriveBandDefinition {
  id: DriveBand;
  label: string;
  maxMinutes: number | null;
  weight: number;
}

export interface DriveBandScope extends DriveBandDefinition {
  zipCount: number;
  children: number;
  reachableChildren: number;
}

export interface MarketScope {
  catchmentMinutes: number;
  childrenWithinCatchment: number;
  childrenAllBands: number;
  reachableChildren: number;
  bands: DriveBandScope[];
}

export interface DashboardQuality {
  score: number;
  statusCompleteness: number;
  zipCompleteness: number;
  activityCompleteness: number;
  leadEvents: number;
  uniqueContacts: number;
  manualEntries: number;
  joinedStatus: number;
  joinedSignals: number;
  statusMissing: number;
  statusMissingWithActivity: number;
  noStatusNoActivity: number;
  zipMissing: number;
  recordedNoAnswerSignals: number;
  exactAgeMatchedContacts: number;
  whatsappRows: number;
  whatsappMatchedContacts: number;
  pflugervilleRows: number;
  pflugervilleMatchedContacts: number;
  pflugervilleAgeLabelsValidated: boolean;
  registrationAgeCounts: Record<"5_7" | "8_10" | "11_13", number>;
  warnings: string[];
  excludedSheets: { sheet: string; reason: string }[];
  sheetInventory: { sheet: string; nonempty_rows: number; nonempty_cells: number; max_columns: number }[];
}

export interface DashboardBundle {
  metadata: {
    title: string;
    generatedAt: string;
    sourceWorkbook: string;
    monthStart: string;
    monthEnd: string;
    ageRelease: string;
    ageProjectionNote: string;
    communityRelease: string;
    catchmentMinutes: number;
    maxModeledMinutes: number;
    driveTimeSource: string;
    privacy: string;
    defaultAudience: AudienceId;
  };
  facilities: Facility[];
  audiences: Audience[];
  driveBands: DriveBandDefinition[];
  scope: MarketScope;
  leadFacts: LeadFact[];
  zipMarkets: ZipMarket[];
  geometry: {
    type: "FeatureCollection";
    features: Array<{
      type: "Feature";
      properties: { zipCode: string; [key: string]: unknown };
      geometry: unknown;
    }>;
  };
  isochrones: {
    type: "FeatureCollection";
    features: Array<{
      type: "Feature";
      properties: { facilityId: string; facilityName: string; minutes: number };
      geometry: unknown;
    }>;
  };
  campaigns: string[];
  stages: string[];
  quality: DashboardQuality;
  methodology: Record<string, string>;
}

export interface DashboardAnalytics {
  facts: LeadFact[];
  kpis: ExecutiveKpis;
  zipOpportunities: ZipOpportunity[];
  campaignPerformance: CampaignPerformance[];
  zipOutcomes: ZipOutcome[];
  campaignZipCells: CampaignZipCell[];
  campaigns: string[];
  zipCodes: string[];
  penetrationBenchmark: number;
  scopeInView: MarketScope;
  penetration: PenetrationSummary;
}

export interface BucketSummary {
  zipCount: number;
  children: number;
  uniqueLeads: number;
  /** Leads still needed for every ZIP in the bucket to reach internal par. */
  leadGap: number;
}

/**
 * The headline answer: how much of the child population inside the catchment we
 * reach, and how that splits across the three buckets.
 */
export interface PenetrationSummary {
  scopeMinutes: number;
  zipCount: number;
  children: number;
  uniqueLeads: number;
  leadsPerThousand: number | null;
  benchmark: number;
  stronghold: BucketSummary;
  underPenetrated: BucketSummary;
  neverReached: BucketSummary;
  /** Share of all in-scope leads produced by stronghold ZIPs. */
  strongholdLeadShare: number | null;
}

export interface ExecutiveKpis {
  uniqueLeads: number;
  positiveLeads: number;
  joinSignals: number;
  unknownOutcomes: number;
  zipCoverage: number;
}

export interface CampaignBreakdown {
  campaign: string;
  uniqueLeads: number;
}

export interface ZipOutcome {
  zipCode: string;
  area: string;
  uniqueLeads: number;
  campaignBreakdown: CampaignBreakdown[];
}

export interface ZipOpportunity extends ZipOutcome {
  positiveLeads: number;
  joinSignals: number;
  unknownOutcomes: number;
  positiveRate: number | null;
  unknownRate: number | null;
  /** Children in the selected audience, not the whole child population. */
  youthPopulation: number | null;
  reachableChildren: number | null;
  /** Confidence in this ZIP's estimate for the selected audience. */
  marketConfidence: string | null;
  penetrationPerThousand: number | null;
  opportunityGap: number;
  opportunityScore: number;
  action: OpportunityAction;
  bucket: PenetrationBucket;
  nearestFacilityId: "leander" | "pflugerville" | null;
  nearestFacilityMiles: number | null;
  nearestDriveMinutes: number | null;
  driveBand: DriveBand;
}

export interface CampaignPerformance {
  campaign: string;
  uniqueLeads: number;
  positiveLeads: number;
  joinSignals: number;
  unknownOutcomes: number;
  positiveRate: number | null;
  unknownRate: number | null;
}

export interface CampaignZipCell {
  campaign: string;
  zipCode: string;
  uniqueLeads: number;
}
