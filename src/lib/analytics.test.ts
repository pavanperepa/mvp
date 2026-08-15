import { describe, expect, it } from "vitest";
import { computeDashboardAnalytics, filterLeadFacts, percentile } from "./analytics";
import type { DashboardBundle, DashboardFilters, LeadFact, ZipMarket } from "@/types/dashboard";

const fact = (overrides: Partial<LeadFact>): LeadFact => ({
  eventId: "L1", contactId: "H1", month: "2026-01", zipCode: "78641", campaign: "Academy",
  campaignLocation: "Leander / Austin", offer: "Academy / coaching", stage: "Interested", positive: true,
  joinedSignal: false, noAnswerSignal: false, hasWhatsappActivity: false, manualEntry: false,
  knownAgeBands: [], unvalidatedPflugervilleAgeLabels: [], ...overrides,
});

const market = (zipCode: string, children: number, distance: number): ZipMarket => ({
  zipCode, area: "Test", latitude: 30.5, longitude: -97.7, landSquareMiles: 10, totalPopulation: 20_000,
  children: { "5_7": children / 3, "8_10": children / 3, "11_13": children / 3, "5_13": children },
  childDensity: { "5_7": children / 30, "8_10": children / 30, "11_13": children / 30, "5_13": children / 10 },
  community: { asianIndianEstimate: 1000, asianIndianMoe: 100, asianIndianShare: 0.05, selectedSouthAsianEstimate: 1500, selectedSouthAsianMoe: 150, selectedSouthAsianShare: 0.075, confidence: "High" },
  distances: { leander: distance, pflugerville: distance + 5 }, nearestFacilityId: "leander", nearestFacilityMiles: distance,
});

const facts: LeadFact[] = [
  fact({ eventId: "L1", contactId: "H1" }),
  fact({ eventId: "L2", contactId: "H1", stage: "Trial" }),
  ...Array.from({ length: 9 }, (_, index) => fact({ eventId: `LA${index}`, contactId: `HA${index + 2}` })),
  fact({ eventId: "LB", contactId: "HB", zipCode: "78660", campaign: "Austin Manual Entry", manualEntry: true }),
];

const bundle: DashboardBundle = {
  metadata: { title: "Test", generatedAt: "2026-01-01", sourceWorkbook: "test.xlsx", monthStart: "2026-01", monthEnd: "2026-02", ageRelease: "2020", communityRelease: "2024", catchmentMiles: 40, privacy: "safe" },
  facilities: [
    { id: "leander", name: "Leander", shortName: "Leander", address: "Address", latitude: 30.5, longitude: -97.7 },
    { id: "pflugerville", name: "Pflugerville", shortName: "Pflugerville", address: "Address", latitude: 30.5, longitude: -97.5 },
  ],
  leadFacts: facts, zipMarkets: [market("78641", 1000, 10), market("78660", 2000, 15)], geometry: { type: "FeatureCollection", features: [] },
  campaigns: ["Academy", "Austin Manual Entry"], stages: ["Interested", "Trial"],
  quality: {} as DashboardBundle["quality"], methodology: {},
};
const filters: DashboardFilters = { monthStart: "2026-01", monthEnd: "2026-02", facility: "all", ageBand: "5_13", campaign: "all", stage: "all", includeManual: false };

describe("dashboard analytics", () => {
  it("calculates percentiles with interpolation", () => expect(percentile([0, 10], 0.75)).toBe(7.5));

  it("excludes manual entries and deduplicates contacts", () => {
    expect(filterLeadFacts(facts, filters)).toHaveLength(11);
    const result = computeDashboardAnalytics(bundle, filters);
    expect(result.kpis.leadEvents).toBe(11);
    expect(result.kpis.uniqueLeads).toBe(10);
    expect(result.kpis.positiveLeads).toBe(10);
  });

  it("uses the selected age population without age-filtering historical leads", () => {
    const result = computeDashboardAnalytics(bundle, { ...filters, ageBand: "5_7" });
    expect(result.kpis.uniqueLeads).toBe(10);
    expect(result.kpis.selectedAgePopulation).toBeCloseTo(1000);
  });

  it("flags large low-coverage ZIPs for growth", () => {
    const result = computeDashboardAnalytics(bundle, filters);
    const lowCoverage = result.zipStats.find((zip) => zip.zipCode === "78660");
    expect(lowCoverage?.action).toBe("Grow coverage");
    expect(lowCoverage?.benchmarkGap).toBeGreaterThan(0);
  });

  it("keeps campaign and monthly totals synchronized", () => {
    const result = computeDashboardAnalytics(bundle, filters);
    expect(result.campaigns[0].uniqueLeads).toBe(result.kpis.uniqueLeads);
    expect(result.monthly.reduce((sum, month) => sum + month.leadEvents, 0)).toBe(result.kpis.leadEvents);
  });
});
