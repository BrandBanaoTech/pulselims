import { expect, test, type Page } from "@playwright/test";

async function expectNoHorizontalOverflow(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
}

async function checkResponsiveWidths(page: Page) {
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalOverflow(page);
  }
}

test("launch pages work from mobile through desktop", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /A clearer flow for modern clinical labs/i })).toBeVisible();
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Sign in", exact: true }),
  ).toHaveAttribute("href", "/login");
  await expect(page.getByRole("heading", { name: "Ready to modernize your laboratory?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Contact Sales", exact: true })).toHaveAttribute(
    "href",
    "mailto:billing@example.test?subject=PulseLIMS%20sales%20enquiry",
  );
  await expect(page.getByText("Laboratory operations, connected")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expect(page.locator('a[href="#"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Twitter|LinkedIn|GitHub/ })).toHaveCount(0);

  await expect(page.locator("#labflow")).toHaveCount(0);
  await expect(page.locator('a[href="#labflow"]')).toHaveCount(0);
  await checkResponsiveWidths(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  const desktopNavigation = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(desktopNavigation).toBeVisible();
  for (const label of ["Product", "Documentation", "Blog", "Pricing"]) {
    await expect(desktopNavigation.getByRole("link", { name: label })).toBeVisible();
  }
  await expect(page.getByRole("navigation", { name: "Explore" }).getByRole("link", { name: "Report controls" })).toHaveAttribute(
    "href",
    "/#report-controls",
  );

  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("link", { name: "Documentation" })
    .click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.getByRole("heading", { name: /practical guide to running your labspace/i })).toBeVisible();
  await checkResponsiveWidths(page);

  await page.getByRole("link", { name: "Review, approve, and release reports" }).click();
  await expect(page).toHaveURL(/\/docs#report-lifecycle$/);
  await expect(page.locator("#report-lifecycle")).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("link", { name: "Blog" })
    .click();
  await expect(page).toHaveURL(/\/blog$/);
  await expect(page.getByRole("heading", { name: /practical ideas for a steadier lab day/i })).toBeVisible();
  await checkResponsiveWidths(page);

  await page.waitForLoadState("networkidle");
  await page.getByRole("link", { name: "Read article" }).first().click();
  await expect(page).toHaveURL(/\/blog\/close-the-specimen-handoff-gap$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: /specimen handoff gap/i })).toBeVisible();
  await checkResponsiveWidths(page);
});

test("pricing page shows server-published plans and manual billing terms", async ({ page }) => {
  await page.route("**/api/v1/billing/plans", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          id: "starter-plan",
          code: "starter",
          name: "Starter",
          description: "For a small laboratory team.",
          monthly_price: "1200.00",
          yearly_price: "12000.00",
          features: ["Sample tracking", "Versioned reports"],
          is_active: true,
        },
      ]),
    });
  });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/pricing");
  await expect(page.getByRole("heading", { name: "Starter" })).toBeVisible();
  await expect(page.getByText("₹1,200 / month")).toBeVisible();
  await expect(page.getByText(/No card is charged/i)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("pricing API failure offers a working contact email instead of a dead-end error", async ({ page }) => {
  await page.route("**/api/v1/billing/plans", (route) => route.abort());
  await page.goto("/pricing");

  await expect(page.getByRole("heading", { name: "Contact us" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Email us" })).toHaveAttribute(
    "href",
    "mailto:billing@example.test?subject=PulseLIMS%20pricing%20enquiry",
  );
  await expect(page.getByText(/Pricing is temporarily unavailable/i)).toHaveCount(0);
});

test("local platform console requires administrator sign-in", async ({ page }) => {
  const response = await page.goto("/platform-admin");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Platform administration" })).toBeVisible();
  await expect(page.getByLabel("Administrator email")).toBeVisible();
});
