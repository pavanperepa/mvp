import { expect, test } from "@playwright/test";

test("dashboard filters and executive views remain synchronized", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Market intelligence dashboard" })).toBeVisible();
  await expect(page.getByText("ZIP opportunity ranking")).toBeVisible();
  await page.getByLabel("Child population").selectOption("5_7");
  await expect(page.getByText("Children 5–7")).toBeVisible();
  const mapLayer = page.getByLabel("Map layer");
  await mapLayer.selectOption("targetChildren");
  await expect(mapLayer).toHaveValue("targetChildren");
  await page.getByRole("combobox", { name: "Campaign", exact: true }).selectOption({ index: 1 });
  await expect(page.getByText("Campaign scorecard")).toBeVisible();
});

test("dashboard is usable at a mobile viewport", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Market intelligence dashboard" })).toBeVisible();
  await expect(page.getByLabel("Dashboard filters")).toBeVisible();
  await expect(page.getByText("Data quality & operating queue")).toBeVisible();
});
