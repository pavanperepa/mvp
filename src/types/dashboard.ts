export type AgeBand = "5_13" | "5_7" | "8_10" | "11_13";
export type FacilityFilter = "all" | "leander" | "pflugerville";
export type MapMetric =
  | "uniqueLeads"
  | "positiveLeads"
  | "targetChildren"
  | "childDensity"
  | "footprint"
  | "benchmarkGap"
  | "southAsianShare";

export interface DashboardFilters {
  monthStart: string;
  monthEnd: string;
  facility: FacilityFilter;
  ageBand: AgeBand;
  campaign: string;
  stage: string;
  includeManual: boolean;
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
    communityRelease: string;
    catchmentMiles: number;
    privacy: string;
  };
  facilities: Facility[];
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
  campaigns: string[];
  stages: string[];
  quality: DashboardQuality;
  methodology: Record<string, string>;
}

export type ZipAction = "Fix follow-up" | "Defend & deepen" | "Grow coverage" | "Monitor";

export interface ZipStat extends ZipMarket {
  leadEvents: number;
  uniqueLeads: number;
  positiveLeads: number;
  joinedSignals: number;
  unreachableOnly: number;
  positiveRate: number | null;
  unreachableRate: number | null;
  targetChildren: number | null;
  selectedChildDensity: number | null;
  footprint: number | null;
  benchmarkGap: number;
  action: ZipAction;
  selectedDistance: number | null;
}

export interface MonthlyMetric {
  month: string;
  leadEvents: number;
  uniqueLeads: number;
  positiveLeads: number;
  joinedSignals: number;
}

export interface CampaignMetric {
  campaign: string;
  offer: string;
  location: string;
  leadEvents: number;
  uniqueLeads: number;
  positiveLeads: number;
  joinedSignals: number;
  unreachableOnly: number;
  negativeOnly: number;
  positiveRate: number;
  statusCompleteness: number;
  zipCompleteness: number;
  stageCounts: Record<string, number>;
}

export interface DashboardAnalytics {
  facts: LeadFact[];
  zipStats: ZipStat[];
  monthly: MonthlyMetric[];
  campaigns: CampaignMetric[];
  benchmarkFootprint: number;
  kpis: {
    leadEvents: number;
    uniqueLeads: number;
    positiveLeads: number;
    joinedSignals: number;
    unreachableOnly: number;
    zipCoverage: number;
    selectedAgePopulation: number;
  };
}
