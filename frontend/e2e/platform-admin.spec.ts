import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("platform administrator can monitor records and confirm access changes", async ({ page }) => {
  let userIsActive = true;
  let labIsActive = true;
  const statusUpdates: string[] = [];
  const requestedAnalyticsPeriods: number[] = [];
  let masterTestName = "Serum sodium";
  let catalogImportApplied = false;
  const createdPlans: Record<string, unknown>[] = [];

  await page.route("**/api/v1/platform-admin/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname.replace("/api/v1", "");

    if (pathname === "/platform-admin/auth/login/start" && request.method() === "POST") {
      await route.fulfill({ json: { verification_token: "verification-token" } });
      return;
    }
    if (pathname === "/platform-admin/auth/login/verify" && request.method() === "POST") {
      await route.fulfill({ json: { access_token: "test-access-token" } });
      return;
    }
    if (pathname === "/platform-admin/users/user-1/status" && request.method() === "PATCH") {
      userIsActive = (request.postDataJSON() as { is_active: boolean }).is_active;
      statusUpdates.push("user");
      await route.fulfill({ json: { id: "user-1", is_active: userIsActive } });
      return;
    }
    if (pathname === "/platform-admin/labs/lab-1/status" && request.method() === "PATCH") {
      labIsActive = (request.postDataJSON() as { is_active: boolean }).is_active;
      statusUpdates.push("lab");
      await route.fulfill({ json: { id: "lab-1", is_active: labIsActive } });
      return;
    }
    if (pathname === "/platform-admin/analytics" && request.method() === "GET") {
      const periodDays = Number(new URL(request.url()).searchParams.get("period_days"));
      requestedAnalyticsPeriods.push(periodDays);
      await route.fulfill({
        json: {
          period_days: periodDays,
          generated_at: "2026-12-13T04:00:00+00:00",
          summary: {
            users_total: 42,
            users_active: 38,
            new_users: 8,
            labs_total: 12,
            labs_active: 10,
            new_labs: 3,
            report_versions: 9,
            new_subscriptions: 2,
            paid_subscription_payments: 1,
            revenue_collected: 1200,
            pending_subscriptions: 1,
            pending_revenue: 300,
            active_paid_subscriptions: 4,
            estimated_monthly_recurring_revenue: 5000,
          },
          series: Array.from({ length: periodDays }, (_, index) => ({
            date: `2026-12-${String(index % 28 + 1).padStart(2, "0")}`,
            label: `Dec ${index % 28 + 1}`,
            users: index === periodDays - 1 ? 8 : 0,
            labs: index === periodDays - 1 ? 3 : 0,
            reports: index === periodDays - 1 ? 9 : 0,
            subscriptions: index === periodDays - 1 ? 2 : 0,
            paid_payments: index === periodDays - 1 ? 1 : 0,
            revenue_collected: index === periodDays - 1 ? 1200 : 0,
          })),
        },
      });
      return;
    }
    if (pathname === "/platform-admin/master-tests/import/preview" && request.method() === "POST") {
      await route.fulfill({
        json: {
          total: 1,
          add: 1,
          update: 0,
          invalid: 0,
          items: [{ row: 1, name: "Imported assay", action: "add", errors: [] }],
        },
      });
      return;
    }
    if (pathname === "/platform-admin/master-tests/import" && request.method() === "POST") {
      catalogImportApplied = true;
      await route.fulfill({ json: { added: 1, updated: 0 } });
      return;
    }
    if (pathname === "/platform-admin/master-tests/test-1" && request.method() === "PUT") {
      masterTestName = (request.postDataJSON() as { official_name: string }).official_name;
      await route.fulfill({ json: { id: "test-1", official_name: masterTestName } });
      return;
    }
    if (pathname === "/platform-admin/master-tests" && request.method() === "GET") {
      await route.fulfill({
        json: {
          items: [{
            id: "test-1",
            loinc_code: "2951-2",
            official_name: masterTestName,
            department: "Clinical Biochemistry",
            sample_type: "Serum (SST)",
            default_tat: "4 Hrs",
            default_price: "250.00",
            pdf_result_fields: ["Sodium"],
            parameters: [{
              id: "parameter-1",
              name: "Sodium",
              unit: "mmol/L",
              reference_value: null,
              reference_low: "135",
              reference_high: "145",
              value_type: "numeric",
              is_required: true,
              display_order: 0,
            }],
            clinical_guidelines: null,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: null,
            used_by_labs: 1,
          }],
          total: 1,
          page: 1,
          page_size: 25,
        },
      });
      return;
    }
    if (pathname === "/platform-admin/plans" && request.method() === "POST") {
      const payload = request.postDataJSON() as Record<string, unknown>;
      const plan = { id: "plan-growth", ...payload };
      createdPlans.push(plan);
      await route.fulfill({ status: 201, json: plan });
      return;
    }
    if (pathname === "/platform-admin/plans" && request.method() === "GET") {
      await route.fulfill({ json: createdPlans });
      return;
    }

    const responses: Record<string, unknown> = {
      "/platform-admin/overview": {
        current_admin_id: "admin-1",
        users_total: 1,
        users_active: 1,
        labs_total: 1,
        labs_active: 1,
        reports_total: 1,
        reports_pending: 1,
        subscriptions_pending: 0,
        recent_activity: [],
      },
      "/platform-admin/users": {
        items: [{
          id: "user-1",
          full_name: "Riley Operator",
          email: "riley@example.test",
          is_active: userIsActive,
          is_verified: true,
          is_platform_admin: false,
          created_at: "2026-01-01T00:00:00Z",
        }],
        total: 1,
        page: 1,
        page_size: 25,
      },
      "/platform-admin/labs": {
        items: [{
          id: "lab-1",
          name: "Northstar Diagnostics",
          license_number: "LIC-100",
          support_email: "lab@example.test",
          is_active: labIsActive,
          created_at: "2026-01-01T00:00:00Z",
          owner_name: "Riley Operator",
          owner_email: "riley@example.test",
          active_members: 2,
          intake_count: 7,
        }],
        total: 1,
        page: 1,
        page_size: 25,
      },
      "/platform-admin/reports": {
        items: [{
          id: "report-12345678-90ab-cdef-1234-567890abcdef",
          lab_id: "lab-1",
          lab_name: "Northstar Diagnostics",
          version_number: 2,
          status: "released",
          is_amended: true,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
          released_at: "2026-01-02T00:00:00Z",
          updated_by: "Riley Operator",
        }],
        total: 1,
        page: 1,
        page_size: 25,
      },
      "/platform-admin/activity": {
        items: [{
          id: "event-1",
          source: "report",
          action: "report_released",
          target_type: "report",
          target_id: "report-12345678-90ab-cdef-1234-567890abcdef",
          created_at: "2026-01-02T00:00:00Z",
          actor_name: "Riley Operator",
          lab_name: "Northstar Diagnostics",
          from_status: "approved",
          to_status: "released",
        }],
        total: 1,
        page: 1,
        page_size: 50,
      },
      "/platform-admin/coupons": [],
      "/platform-admin/subscriptions": [],
      "/platform-admin/audit": [],
    };

    const response = responses[pathname];
    if (response === undefined) {
      await route.fulfill({ status: 404, json: { detail: `Unexpected endpoint: ${pathname}` } });
      return;
    }
    await route.fulfill({ json: response });
  });

  await page.goto("/platform-admin");
  await page.getByLabel("Administrator email").fill("admin@example.test");
  await page.getByLabel("Password").fill("not-a-real-password");
  await page.getByRole("button", { name: "Continue with email verification" }).click();
  await page.getByLabel("6-digit verification code").fill("123456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "PulseLIMS control center" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Platform overview" })).toBeVisible();

  await page.getByRole("button", { name: "Users" }).click();
  await expect(page.getByText("riley@example.test")).toBeVisible();
  await page.getByRole("button", { name: "Suspend", exact: true }).click();
  const userDialog = page.getByRole("dialog");
  await expect(userDialog).toContainText("active sessions will be revoked");
  await userDialog.getByRole("button", { name: "Confirm suspension" }).click();
  await expect(page.getByText("User suspended successfully.", { exact: true })).toBeVisible();
  await expect.poll(() => userIsActive).toBe(false);

  await page.getByRole("button", { name: "Labs" }).click();
  await expect(page.getByText("Northstar Diagnostics")).toBeVisible();
  await page.getByRole("button", { name: "Suspend workspace" }).click();
  const labDialog = page.getByRole("dialog");
  await expect(labDialog).toContainText("members will lose workspace access");
  await labDialog.getByRole("button", { name: "Confirm suspension" }).click();
  await expect(page.getByText("Laboratory suspended successfully.", { exact: true })).toBeVisible();
  await expect.poll(() => labIsActive).toBe(false);

  await page.getByRole("button", { name: "Master catalog" }).click();
  await expect(page.getByRole("heading", { name: "Master test catalog" })).toBeVisible();
  await expect(page.getByText("Serum sodium")).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).click();
  const catalogEditor = page.getByRole("dialog", { name: "Edit master test" });
  await expect(catalogEditor).toContainText("Lab-specific prices remain unchanged");
  await catalogEditor.getByLabel("Official test name").fill("Serum sodium assay");
  await catalogEditor.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Master catalog test updated.")).toBeVisible();
  await expect.poll(() => masterTestName).toBe("Serum sodium assay");

  await page.getByRole("button", { name: "Import with preview" }).click();
  const importFile = Buffer.from(JSON.stringify([{
    loinc_code: "9999-1",
    official_name: "Imported assay",
    department: "Clinical Biochemistry",
    sample_type: "Serum (SST)",
    default_tat: "24 Hrs",
    default_price: "100.00",
  }]));
  await page.getByLabel("Choose catalog JSON file").setInputFiles({
    name: "catalog.json",
    mimeType: "application/json",
    buffer: importFile,
  });
  await expect(page.getByText("Imported assay")).toBeVisible();
  await expect(page.getByText("Valid", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Apply import" }).click();
  await expect(page.getByText("Catalog import complete: 1 added, 0 updated.")).toBeVisible();
  await expect.poll(() => catalogImportApplied).toBe(true);

  const catalogDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const catalogDownload = await catalogDownloadPromise;
  expect(catalogDownload.suggestedFilename()).toContain("pulselims-master-test-catalog-");

  await page.getByRole("button", { name: "Reports" }).click();
  await expect(page.getByText("Report workflow monitor")).toBeVisible();
  await expect(page.getByText("Northstar Diagnostics").last()).toBeVisible();
  await expect(page.getByText(/Clinical content and patient details are intentionally excluded/)).toBeVisible();
  await expect(page.getByText(/Patient Name|Clinical Results/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Edit|Delete|Impersonate/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Activity" }).click();
  await expect(page.getByRole("heading", { name: "Global activity timeline" })).toBeVisible();
  await expect(page.getByText("report released")).toBeVisible();

  await page.getByRole("button", { name: "Analytics" }).click();
  await expect(page.getByRole("heading", { name: "Platform performance" })).toBeVisible();
  await expect(page.getByText("Verified collections", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "User and laboratory growth" })).toBeVisible();
  await expect(page.getByText(/Patient billing is excluded/)).toBeVisible();
  await page.getByLabel("Analytics reporting period").selectOption("90");
  await expect.poll(() => requestedAnalyticsPeriods.at(-1)).toBe(90);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain("90-days-2026-12-13.csv");
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  if (!downloadPath) throw new Error("Analytics CSV download did not produce a file.");
  const csv = await readFile(downloadPath, "utf8");
  expect(csv).toContain("New users in period");
  expect(csv).toContain("Verified subscription collections in period (INR)");
  expect(csv).toContain("1200");

  await page.getByRole("button", { name: "Billing" }).click();
  await expect(page.getByRole("navigation", { name: "Billing administration sections" })).toBeVisible();
  await expect(page.getByText(/Independently verify payment before activating a subscription/)).toBeVisible();
  await page.getByRole("button", { name: "Plans" }).click();
  await expect(page.getByRole("heading", { name: "Create pricing plan" })).toBeVisible();
  await page.getByLabel("Plan code").fill("Growth Plan");
  await expect(page.getByLabel("Plan code")).toHaveValue("growth-plan");
  await page.getByLabel("Public plan name").fill("Growth Plan");
  await page.getByLabel("Plan description").fill("For growing labs.");
  await page.getByLabel("Monthly INR").fill("2500");
  await page.getByLabel("Yearly INR").fill("25000");
  await page.getByLabel("Plan features").fill("Unlimited tests\nVersioned reports");
  await page.getByRole("button", { name: "Create plan" }).click();
  await expect(page.getByText("Plan created and published to the public pricing page.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Growth Plan/ })).toBeVisible();
  expect(createdPlans[0].code).toBe("growth-plan");
  expect(createdPlans[0].features).toEqual(["Unlimited tests", "Versioned reports"]);
  expect(statusUpdates).toEqual(["user", "lab"]);
});
