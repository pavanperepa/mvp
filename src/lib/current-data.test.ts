import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { DashboardBundle } from "@/types/dashboard";

const bundle = JSON.parse(readFileSync(resolve("public/data/dashboard.json"), "utf-8")) as DashboardBundle;

describe("current dashboard bundle", () => {
  it("matches the reviewed workbook baseline", () => {
    expect(bundle.leadFacts).toHaveLength(350);
    expect(new Set(bundle.leadFacts.map((fact) => fact.contactId)).size).toBe(328);
    expect(bundle.quality.manualEntries).toBe(23);
    expect(bundle.quality.joinedStatus).toBe(12);
    expect(bundle.quality.joinedSignals).toBe(17);
    expect(bundle.quality.exactAgeMatchedContacts).toBe(8);
  });

  it("contains no lead PII fields", () => {
    const serialized = JSON.stringify(bundle);
    for (const key of ["email_norm", "phone_norm", "full_name", "parent_name", "student_name", "address_raw", "notes", "source_row"]) {
      expect(serialized).not.toContain(`\"${key}\"`);
    }
    expect(serialized).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    expect(serialized).not.toContain("META_ACCESS_TOKEN");
    expect(serialized).not.toContain("access_token");
  });

  it("bands every modeled ZIP by routed drive time", () => {
    const modeled = bundle.zipMarkets.filter((market) => market.nearestDriveMinutes !== null);
    expect(modeled.length).toBeGreaterThan(50);
    for (const market of modeled) {
      expect(market.driveBand).not.toBe("unknown");
      expect(market.driveWeight).toBeGreaterThanOrEqual(0);
      // Drive time must not be silently substituted by distance.
      expect(market.nearestDriveMinutes).toBeGreaterThan(0);
    }
    expect(bundle.isochrones.features.length).toBeGreaterThan(0);
  });

  it("reports a catchment materially smaller than the full modeled area", () => {
    const { childrenWithinCatchment, childrenAllBands } = bundle.scope;
    expect(childrenWithinCatchment).toBeGreaterThan(0);
    expect(childrenWithinCatchment).toBeLessThan(childrenAllBands);
  });

  it("keeps out-of-region lead ZIPs visible but out of market totals", () => {
    const unknown = bundle.scope.bands.find((band) => band.id === "unknown");
    expect(unknown?.zipCount).toBeGreaterThan(0);
    expect(unknown?.reachableChildren).toBe(0);
    const banded = bundle.scope.bands
      .filter((band) => band.id !== "unknown")
      .reduce((total, band) => total + band.children, 0);
    expect(bundle.scope.childrenAllBands).toBe(banded);
  });

  it("sources child counts from the current ACS release, not the 2020 count", () => {
    expect(bundle.metadata.ageRelease).toContain("ACS");
    expect(bundle.metadata.ageRelease).not.toMatch(/^2020 Decennial/);
    const leander = bundle.zipMarkets.find((market) => market.zipCode === "78641");
    expect(leander?.childrenMoe).toBeGreaterThan(0);
    expect(leander?.childrenConfidence).toBeTruthy();
  });

  it("carries no advertising spend or platform metric of any kind", () => {
    expect("metaAds" in bundle).toBe(false);
    const serialized = JSON.stringify(bundle).toLowerCase();
    for (const term of ["metaads", "meta-attributed", "costperlead", "impressions", "adaccount", "access_token"]) {
      expect(serialized).not.toContain(term);
    }
  });

  it("contains only Austin-market campaign locations", () => {
    expect(bundle.leadFacts.every((fact) =>
      fact.campaignLocation === "Leander / Austin" || fact.campaignLocation === "Pflugerville",
    )).toBe(true);
  });
});
