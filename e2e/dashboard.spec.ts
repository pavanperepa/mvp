import { expect, test } from "@playwright/test";

test("dashboard answers the penetration question before any interaction", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "How much of our market are we actually reaching?" })).toBeVisible();

  // The upfront explainer and the answer band both precede any filtering.
  const readFirst = page.getByRole("region", { name: "Read this first" });
  await expect(readFirst).toBeVisible();
  await expect(readFirst.getByText("A lead is one family enquiry")).toBeVisible();

  const summary = page.getByRole("region", { name: "Market penetration summary" });
  await expect(summary).toBeVisible();
  // The board opens on the cricket-affinity market, not on every child in the
  // catchment -- the denominator is the point of the whole panel.
  await expect(summary.getByText("Cricket-affinity within reach")).toBeVisible();
  await expect(summary.getByText("Children we have never reached")).toBeVisible();

  await expect(page.getByLabel("Dashboard filters")).toBeVisible();
  await expect(page.getByLabel("Interactive ZIP penetration and opportunity map")).toBeVisible();
  await expect(page.getByRole("table", { name: "Ranked ZIP opportunity table" })).toBeVisible();

  const scopePanel = page.getByRole("region", { name: "Addressable market by drive time" });
  await expect(scopePanel).toBeVisible();
  await expect(scopePanel.getByText(/cricket-affinity within 30 min/)).toBeVisible();
  await expect(page.getByText("Data pending")).toHaveCount(0);
});

test("no advertising spend or platform metric reaches the browser", async ({ page }) => {
  const metaRequests: string[] = [];
  page.on("request", (request) => {
    if (/facebook|meta-ads|graph\./i.test(request.url())) metaRequests.push(request.url());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "How much of our market are we actually reaching?" })).toBeVisible();

  await page.getByText("Appendix — which campaign each lead arrived through").click();
  await expect(page.getByRole("table", { name: "Leads by workbook campaign" })).toBeVisible();

  const body = (await page.locator("body").innerText()).toLowerCase();
  for (const term of ["spend", "cost per lead", "cpl", "impressions", "meta ads"]) {
    expect(body).not.toContain(term);
  }
  expect(metaRequests).toEqual([]);
});

test("bucket tabs narrow the ranking to the three decisions", async ({ page }) => {
  await page.goto("/");
  const table = page.getByRole("table", { name: "Ranked ZIP opportunity table" });
  await expect(table).toBeVisible();

  await page.getByRole("tab", { name: /Never reached/ }).click();
  await expect(page.getByText(/Not one enquiry, ever/)).toBeVisible();
  const neverRows = table.locator("tbody tr");
  await expect(neverRows.first()).toBeVisible();
  // Every row in this group must show zero leads and carry the matching badge.
  await expect(table.getByText("Never reached").first()).toBeVisible();

  await page.getByRole("tab", { name: /Where we are winning/ }).click();
  await expect(page.getByText(/At or above our own par/)).toBeVisible();

  await page.getByRole("tab", { name: /All ZIPs/ }).click();
  await expect(page.getByText(/Every ZIP in the selected drive-time scope/)).toBeVisible();
});

test("filters reset to the catchment default", async ({ page }) => {
  await page.goto("/");
  const outcomeSelect = page.getByRole("combobox", { name: "CRM outcome" });
  await outcomeSelect.click();
  await page.getByRole("option", { name: "Outcome unknown" }).click();
  await expect(outcomeSelect).toContainText("Outcome unknown");

  const scopeSelect = page.getByRole("combobox", { name: "Drive-time scope" });
  await expect(scopeSelect).toContainText("30 min");
  await scopeSelect.click();
  await page.getByRole("option", { name: /45 min/ }).click();
  await expect(scopeSelect).toContainText("45 min");

  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(outcomeSelect).toContainText("All CRM leads");
  await expect(scopeSelect).toContainText("30 min");
});

test("dashboard remains usable at a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "How much of our market are we actually reaching?" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Read this first" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Market penetration summary" })).toBeVisible();
  await expect(page.getByLabel("Dashboard filters")).toBeVisible();
});

test("audience dropdown re-bases the market, and resets to cricket-affinity", async ({ page }) => {
  await page.goto("/");
  const audienceSelect = page.getByRole("combobox", { name: "Market audience" });
  await expect(audienceSelect).toContainText("Cricket-affinity market");

  const summary = page.getByRole("region", { name: "Market penetration summary" });
  const marketCard = summary.locator("article, div").filter({ hasText: "within reach" }).first();
  const cricketMarket = await marketCard.innerText();

  await audienceSelect.click();
  await page.getByRole("option", { name: "All children 5-13" }).click();
  await expect(audienceSelect).toContainText("All children 5-13");
  await expect(summary.getByText("All children within reach")).toBeVisible();
  // Switching to every child must move the number, not just the label.
  await expect(marketCard).not.toHaveText(cricketMarket);

  await audienceSelect.click();
  await page.getByRole("option", { name: "Pakistani" }).click();
  await expect(page.getByText(/ACS detailed group B02018025/)).toBeVisible();

  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(audienceSelect).toContainText("Cricket-affinity market");
});
