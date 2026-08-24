import { describe, expect, it } from "vitest";
import {
  attributedLeadFacts,
  computeDashboardAnalytics,
  filterLeadFacts,
  getAustinCampaigns,
  formatMonth,
  monthOptions,
} from "./analytics";
import type { DashboardBundle, DashboardFilters, LeadFact, ZipMarket } from "@/types/dashboard";

const fact = (overrides: Partial<LeadFact>): LeadFact => ({
  eventId: "L1",
  contactId: "H1",
  month: "2025-09",
  zipCode: "78641",
  campaign: "Austin Academy",
  campaignLocation: "Leander / Austin",
  offer: "Academy / coaching",
  stage: "Interested",
  positive: true,
  joinedSignal: false,
  noAnswerSignal: false,
  hasWhatsappActivity: false,
  manualEntry: false,
  knownAgeBands: [],
  unvalidatedPflugervilleAgeLabels: [],
  ...overrides,
});

const market = (zipCode: string): ZipMarket => ({
  zipCode,
  area: zipCode === "78641" ? "Leander" : "Pflugerville",
  latitude: 30.5,
  longitude: -97.7,
  landSquareMiles: 10,
  totalPopulation: 20_000,
  children: { "5_7": 300, "8_10": 300, "11_13": 300, "5_13": 900 },
  childDensity: { "5_7": 30, "8_10": 30, "11_13": 30, "5_13": 90 },
  community: {
    asianIndianEstimate: 1000,
    asianIndianMoe: 100,
    asianIndianShare: 0.05,
    selectedSouthAsianEstimate: 1500,
    selectedSouthAsianMoe: 150,
    selectedSouthAsianShare: 0.075,
    confidence: "High",
  },
  distances: { leander: 10, pflugerville: 15 },
  nearestFacilityId: "leander",
  nearestFacilityMiles: 10,
  childrenMoe: 90,
  childrenConfidence: "High",
  reachableChildren: 900,
  driveMinutes: { leander: 12, pflugerville: 20 },
  nearestDriveMinutes: 12,
  nearestFacilityByDrive: "leander",
  driveBand: "core",
  driveWeight: 1,
});

const facts: LeadFact[] = [
  fact({ eventId: "L1", contactId: "H1", month: "2025-09", zipCode: "" }),
  fact({ eventId: "L2", contactId: "H1", month: "2025-10", zipCode: "78641" }),
  fact({ eventId: "L3", contactId: "H2", month: "2025-12", zipCode: "78660", campaign: "Pflugerville Camp", campaignLocation: "Pflugerville", positive: false, stage: "Unreachable / pending" }),
  fact({ eventId: "L4", contactId: "H3", month: "2025-11", zipCode: "78641", positive: false, stage: "Status missing" }),
  fact({ eventId: "L5", contactId: "H4", month: "2025-11", zipCode: "78641", positive: false, stage: "Negative / disqualified" }),
  fact({ eventId: "L6", contactId: "H5", month: "2025-11", campaign: "Houston Camp", campaignLocation: "Houston" }),
  fact({ eventId: "L7", contactId: "H6", month: "2025-11", campaign: "Austin Manual Entry", manualEntry: true }),
];

const bundle: DashboardBundle = {
  metadata: {
    title: "Test",
    generatedAt: "2026-01-01",
    sourceWorkbook: "test.xlsx",
    monthStart: "2025-09",
    monthEnd: "2025-12",
    ageRelease: "ACS 2024 5-year B09001",
    ageProjectionNote: "",
    communityRelease: "2024",
    catchmentMinutes: 30,
    maxModeledMinutes: 45,
    driveTimeSource: "OSRM free-flow driving times.",
    privacy: "safe",
  },
  facilities: [],
  driveBands: [
    { id: "core", label: "Core", maxMinutes: 15, weight: 1 },
    { id: "comfortable", label: "Comfortable", maxMinutes: 30, weight: 0.6 },
    { id: "stretch", label: "Stretch", maxMinutes: 45, weight: 0.2 },
    { id: "outside", label: "Outside", maxMinutes: null, weight: 0 },
  ],
  scope: {
    catchmentMinutes: 30,
    childrenWithinCatchment: 1800,
    childrenAllBands: 1800,
    reachableChildren: 1800,
    bands: [],
  },
  leadFacts: facts,
  zipMarkets: [market("78641"), market("78660")],
  geometry: {
    type: "FeatureCollection",
    features: ["78641", "78660"].map((zipCode) => ({ type: "Feature", properties: { zipCode }, geometry: null })),
  },
  isochrones: { type: "FeatureCollection", features: [] },
  campaigns: [],
  stages: [],
  quality: {} as DashboardBundle["quality"],
  methodology: {},
};

const filters: DashboardFilters = {
  monthStart: "2025-09",
  monthEnd: "2025-12",
  campaign: "all",
  outcome: "all",
  driveScope: "catchment",
};

describe("Austin CRM analytics", () => {
  it("uses inclusive month boundaries and rejects out-of-order month lists", () => {
    expect(filterLeadFacts(facts, filters).map((row) => row.eventId)).toEqual(["L1", "L2", "L3", "L4", "L5"]);
    expect(monthOptions("2025-09", "2025-12")).toEqual(["2025-09", "2025-10", "2025-11", "2025-12"]);
    expect(monthOptions("2025-12", "2025-09")).toEqual([]);
    expect(formatMonth("2025-09")).toBe("Sep 2025");
  });

  it("excludes Houston, unclassified, and manual acquisition rows", () => {
    const scoped = filterLeadFacts(facts, filters);
    expect(scoped.some((row) => row.campaign === "Houston Camp")).toBe(false);
    expect(scoped.some((row) => row.manualEntry)).toBe(false);
    expect(getAustinCampaigns(facts)).toEqual(["Austin Academy", "Pflugerville Camp"]);
  });

  it("deduplicates contacts and uses one campaign/ZIP attribution", () => {
    const scoped = filterLeadFacts(facts, filters);
    const attributed = attributedLeadFacts(scoped);
    expect(attributed).toHaveLength(4);
    expect(attributed.find((row) => row.contactId === "H1")?.zipCode).toBe("78641");

    const analytics = computeDashboardAnalytics(bundle, filters);
    expect(analytics.kpis.uniqueLeads).toBe(4);
    expect(analytics.zipOutcomes.reduce((sum, zip) => sum + zip.uniqueLeads, 0)).toBe(4);
    expect(analytics.campaignZipCells.reduce((sum, cell) => sum + cell.uniqueLeads, 0)).toBe(4);
  });

  it("filters outcomes using the deduplicated contact history", () => {
    expect(computeDashboardAnalytics(bundle, { ...filters, outcome: "positive" }).kpis.uniqueLeads).toBe(1);
    expect(computeDashboardAnalytics(bundle, { ...filters, outcome: "unreachable" }).kpis.uniqueLeads).toBe(1);
    expect(computeDashboardAnalytics(bundle, { ...filters, outcome: "negative" }).kpis.uniqueLeads).toBe(1);
    expect(computeDashboardAnalytics(bundle, { ...filters, outcome: "missing" }).kpis.uniqueLeads).toBe(1);
    expect(computeDashboardAnalytics(bundle, { ...filters, outcome: "miscellaneous" }).kpis.uniqueLeads).toBe(0);
  });

  it("builds transparent ZIP penetration and campaign outcome metrics", () => {
    const analytics = computeDashboardAnalytics(bundle, filters);
    expect(analytics.kpis).toMatchObject({ uniqueLeads: 4, positiveLeads: 1, unknownOutcomes: 1, zipCoverage: 1 });
    expect(analytics.zipOpportunities.find((zip) => zip.zipCode === "78641")).toMatchObject({
      uniqueLeads: 3,
      positiveLeads: 1,
      unknownOutcomes: 1,
      youthPopulation: 900,
    });
    expect(analytics.campaignPerformance.find((campaign) => campaign.campaign === "Austin Academy")).toMatchObject({
      uniqueLeads: 3,
      positiveLeads: 1,
      unknownOutcomes: 1,
    });
  });

});

describe("drive-time banding", () => {
  it("discounts a distant ZIP without dropping it from the ranking", () => {
    const near = { ...market("78641"), nearestDriveMinutes: 12, driveBand: "core" as const, driveWeight: 1, reachableChildren: 900 };
    const far = { ...market("78660"), nearestDriveMinutes: 40, driveBand: "stretch" as const, driveWeight: 0.2, reachableChildren: 180 };
    const scoped = computeDashboardAnalytics({ ...bundle, zipMarkets: [near, far] }, { ...filters, driveScope: "modeled" });

    // Both ZIPs survive; the far one simply scores lower on market size.
    expect(scoped.zipOpportunities.map((zip) => zip.zipCode).sort()).toEqual(["78641", "78660"]);
    const farRow = scoped.zipOpportunities.find((zip) => zip.zipCode === "78660");
    expect(farRow?.reachableChildren).toBe(180);
    expect(farRow?.driveBand).toBe("stretch");
  });

  it("excludes ZIPs beyond the modeled drive range from the ranking", () => {
    const unroutable = { ...market("78660"), nearestDriveMinutes: 90, driveBand: "outside" as const, driveWeight: 0 };
    const scoped = computeDashboardAnalytics({ ...bundle, zipMarkets: [market("78641"), unroutable] }, { ...filters, driveScope: "modeled" });
    expect(scoped.zipOpportunities.map((zip) => zip.zipCode)).toEqual(["78641"]);
  });

  it("summarizes scope over the ZIPs actually in view", () => {
    const scoped = computeDashboardAnalytics(bundle, filters);
    expect(scoped.scopeInView.catchmentMinutes).toBe(30);
    expect(scoped.scopeInView.childrenWithinCatchment).toBeGreaterThan(0);
  });
});

describe("penetration buckets", () => {
  const reached = { ...market("78641"), nearestDriveMinutes: 12 };
  const untouched = { ...market("79999"), nearestDriveMinutes: 20, driveBand: "comfortable" as const, driveWeight: 0.6, reachableChildren: 540 };

  it("separates a ZIP with no leads at all from one that is merely quiet", () => {
    const scoped = computeDashboardAnalytics({ ...bundle, zipMarkets: [reached, market("78660"), untouched] }, filters);
    const never = scoped.zipOpportunities.find((zip) => zip.zipCode === "79999");
    expect(never).toMatchObject({ uniqueLeads: 0, bucket: "neverReached", action: "Never reached" });
    // A ZIP the Census knows about but the workbook does not must still appear.
    expect(scoped.penetration.neverReached).toMatchObject({ zipCount: 1, children: 900 });
  });

  it("reports reach against the child population rather than against itself", () => {
    const scoped = computeDashboardAnalytics({ ...bundle, zipMarkets: [reached, market("78660"), untouched] }, filters);
    expect(scoped.penetration.children).toBe(2700);
    expect(scoped.penetration.uniqueLeads).toBe(4);
    expect(scoped.penetration.leadsPerThousand).toBeCloseTo(1.481, 2);
    expect(scoped.penetration.strongholdLeadShare).toBeGreaterThan(0);
    expect(
      scoped.penetration.stronghold.uniqueLeads
      + scoped.penetration.underPenetrated.uniqueLeads
      + scoped.penetration.neverReached.uniqueLeads,
    ).toBe(scoped.penetration.uniqueLeads);
  });

  it("defaults the ranking to the catchment and widens only when asked", () => {
    const stretch = { ...market("78660"), nearestDriveMinutes: 40, driveBand: "stretch" as const, driveWeight: 0.2, reachableChildren: 180 };
    const markets = [reached, stretch];
    expect(computeDashboardAnalytics({ ...bundle, zipMarkets: markets }, filters).zipOpportunities.map((zip) => zip.zipCode)).toEqual(["78641"]);
    expect(
      computeDashboardAnalytics({ ...bundle, zipMarkets: markets }, { ...filters, driveScope: "modeled" }).zipOpportunities.map((zip) => zip.zipCode).sort(),
    ).toEqual(["78641", "78660"]);
  });
});
