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
  audiences: {
    cricket: { children: 90, moe: 20, confidence: "High", reachableChildren: 90 },
    southAsian: { children: 75, moe: 18, confidence: "High", reachableChildren: 75 },
    indian: { children: 60, moe: 15, confidence: "High", reachableChildren: 60 },
    pakistani: { children: 10, moe: 6, confidence: "Medium", reachableChildren: 10 },
    bangladeshi: { children: 3, moe: 4, confidence: "Low", reachableChildren: 3 },
    sriLankan: { children: 2, moe: 3, confidence: "Low", reachableChildren: 2 },
    otherCricketNations: { children: 15, moe: 8, confidence: "Medium", reachableChildren: 15 },
    all: { children: 900, moe: 90, confidence: "High", reachableChildren: 900 },
  },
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
    defaultAudience: "cricket",
  },
  facilities: [],
  audiences: [
    { id: "cricket", label: "Cricket-affinity market", shortLabel: "Cricket-affinity", description: "" },
    { id: "all", label: "All children 5-13", shortLabel: "All children", description: "" },
  ],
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
  audience: "all",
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
    // Band weighting now lives on the audience estimate, since the denominator
    // is audience-specific; the top-level field is only a legacy fallback.
    const banded = (zipCode: string, weight: number) => {
      const base = market(zipCode);
      return {
        ...base,
        audiences: {
          ...base.audiences,
          all: { ...base.audiences.all, reachableChildren: 900 * weight },
        },
        reachableChildren: 900 * weight,
      };
    };
    const near = { ...banded("78641", 1), nearestDriveMinutes: 12, driveBand: "core" as const, driveWeight: 1 };
    const far = { ...banded("78660", 0.2), nearestDriveMinutes: 40, driveBand: "stretch" as const, driveWeight: 0.2 };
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
  it("measures the market against the selected audience, not the whole child population", () => {
    const markets = [reached, market("78660"), untouched];
    const everyone = computeDashboardAnalytics({ ...bundle, zipMarkets: markets }, filters);
    const cricket = computeDashboardAnalytics({ ...bundle, zipMarkets: markets }, { ...filters, audience: "cricket" });

    // Same leads, a tenth of the denominator: penetration is an order of
    // magnitude higher against the market the academy actually sells into.
    expect(cricket.penetration.uniqueLeads).toBe(everyone.penetration.uniqueLeads);
    expect(cricket.penetration.children).toBe(270);
    expect(everyone.penetration.children).toBe(2700);
    expect(cricket.penetration.leadsPerThousand).toBeCloseTo(14.81, 2);
  });

  it("carries each audience's own confidence onto the ranked rows", () => {
    const markets = [reached, market("78660")];
    const solid = computeDashboardAnalytics({ ...bundle, zipMarkets: markets }, { ...filters, audience: "indian" });
    const thin = computeDashboardAnalytics({ ...bundle, zipMarkets: markets }, { ...filters, audience: "sriLankan" });
    expect(solid.zipOpportunities[0].marketConfidence).toBe("High");
    // Two children in a ZIP is not a target, and the row has to say so.
    expect(thin.zipOpportunities[0].marketConfidence).toBe("Low");
    expect(thin.zipOpportunities[0].youthPopulation).toBe(2);
  });

  it("scales the par-setting floor to the audience so a narrow one still has a benchmark", () => {
    const markets = [reached, market("78660"), untouched];
    // A fixed 500-child floor would disqualify every ZIP once the denominator is
    // a single detailed group, collapsing par to zero and flattening the ranking.
    const cricket = computeDashboardAnalytics({ ...bundle, zipMarkets: markets }, { ...filters, audience: "cricket" });
    expect(cricket.penetrationBenchmark).toBeGreaterThan(0);
    expect(cricket.zipOpportunities.some((zip) => zip.bucket === "stronghold")).toBe(true);
  });

  it("falls back to the full child population when a bundle predates audiences", () => {
    const legacy = markets_without_audiences();
    const analytics = computeDashboardAnalytics({ ...bundle, zipMarkets: legacy }, filters);
    expect(analytics.penetration.children).toBe(1800);
  });
});

/** A pre-audience bundle shape, to prove the fallback path still ranks ZIPs. */
function markets_without_audiences(): ZipMarket[] {
  return ["78641", "78660"].map((zipCode) => {
    const base = { ...market(zipCode) } as Partial<ZipMarket>;
    delete base.audiences;
    return base as ZipMarket;
  });
}
