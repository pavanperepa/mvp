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
  });
});
