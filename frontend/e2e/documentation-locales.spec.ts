import { expect, test } from "@playwright/test";

test("documentation locales are static, linked, and clearly marked for review", async ({ page }) => {
  await page.goto("/docs");
  await expect(page.getByRole("heading", {
    name: "A practical guide to running your LabSpace",
  })).toBeVisible();
  await page.locator("details summary").click();
  await expect(page.getByRole("link", { name: /हिन्दी/ })).toHaveAttribute(
    "href",
    "/docs/hi",
  );
  await expect(page.getByRole("link", { name: /العربية/ })).toHaveAttribute(
    "href",
    "/docs/ar",
  );
  await expect(page.locator("details ul li")).toHaveCount(39);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://pulselims.example.test/docs",
  );
  await expect(page.locator('link[hreflang="hi"]')).toHaveAttribute(
    "href",
    "https://pulselims.example.test/docs/hi",
  );

  let documentationApiRequests = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/")) documentationApiRequests += 1;
  });
  await page.goto("/docs/hi");
  const hindiDocumentation = page.locator("main");
  await expect(hindiDocumentation).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("note")).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://pulselims.example.test/docs/hi",
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(
    "A practical guide to running your LabSpace",
  );
  expect(documentationApiRequests).toBe(0);

  await page.goto("/docs/ar");
  const arabicDocumentation = page.locator("main");
  await expect(arabicDocumentation).toHaveAttribute("lang", "ar");
  await expect(arabicDocumentation).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("note")).toBeVisible();
});
