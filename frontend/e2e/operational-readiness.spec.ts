import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const API = "http://127.0.0.1:3100/api/v1";
const LAB_ID = "00000000-0000-4000-8000-000000000001";
const INTAKE_ID = "00000000-0000-4000-8000-000000000002";
const TEST_ID = "00000000-0000-4000-8000-000000000003";

test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", (route) => route.abort());
});

async function seedAuthenticatedLab(
  page: Page,
  permissions: string[],
  labRole: "owner" | "staff" = "staff",
) {
  const user = {
    id: "00000000-0000-4000-8000-000000000004",
    email: "operator@example.test",
    full_name: "Browser Test Operator",
    mobile: null,
    default_lab: "Browser Test Laboratory",
    default_lab_id: LAB_ID,
    role: labRole === "owner" ? "Owner" : "Lab staff",
    lab_role: labRole,
    is_lab_owner: labRole === "owner",
    permissions,
    is_active: true,
    is_verified: true,
    is_platform_admin: false,
    created_at: "2026-03-01T00:00:00Z",
  };

  await page.route(`${API}/auth/refresh`, async (route) => {
    await route.fulfill({
      json: {
        access_token: "browser-test-token",
        token_type: "bearer",
        user,
      },
    });
  });
  await page.route(`${API}/billing/access`, async (route) => {
    await route.fulfill({
      json: {
        access_status: "trialing",
        can_write: true,
        reason: "trial",
        trial_started_at: "2026-03-01T00:00:00Z",
        trial_ends_at: "2026-03-15T00:00:00Z",
        trial_days_remaining: 14,
        subscription_status: null,
        payment_status: null,
        plan_name: null,
        period_end: null,
      },
    });
  });
  await page.addInitScript(
    ({ labId, user }) => {
      localStorage.setItem(
        "lims-auth-storage",
        JSON.stringify({
          state: {
            token: "browser-test-token",
            activeLab: labId,
            user,
          },
          version: 0,
        }),
      );
    },
    { labId: LAB_ID, user },
  );
}

async function mockLabWorkspace(page: Page) {
  await page.route(`${API}/labs`, async (route) => {
    await route.fulfill({
      json: [
        {
          id: LAB_ID,
          name: "Browser Test Laboratory",
          owner_id: "00000000-0000-4000-8000-000000000004",
          support_email: "lab@example.test",
          contact_phone: "+919876543210",
          timezone: "Asia/Kolkata",
          address: { city: "Pune", state: "Maharashtra", country: "India" },
          is_active: true,
        },
      ],
    });
  });
}

async function gotoInteractivePage(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
}

test("owner registration requests and verifies an email code", async ({ page }) => {
  await page.route(`${API}/auth/request-otp`, async (route) => {
    await route.fulfill({
      json: {
        message: "Please check your email.",
        email_verification_token: "test-registration-token",
        mobile_verification_token: "",
        expires_in_minutes: 10,
      },
    });
  });
  await page.route(`${API}/auth/register`, async (route) => {
    await route.fulfill({
      status: 201,
      json: {
        id: "00000000-0000-4000-8000-000000000005",
        email: "new-owner@example.test",
        full_name: "New Lab Owner",
        mobile: "+919876543210",
        is_active: true,
        is_verified: true,
      },
    });
  });

  await gotoInteractivePage(page, "/register");
  await page.getByLabel("Full Name").fill("New Lab Owner");
  await page.getByLabel("Email", { exact: true }).fill("new-owner@example.test");
  await page.getByLabel("Mobile Number").fill("9876543210");
  await page.getByLabel("Secure Password").fill("StrongPassword1!");
  await page.getByLabel(/I agree to the Terms of Service/).check();
  const continueButton = page.getByRole("button", { name: "Continue to Verify Email" });
  await expect(continueButton).toBeEnabled();
  await continueButton.click();
  await expect(page.getByLabel("Email OTP")).toBeVisible();
  await page.getByLabel("Email OTP").fill("123456");
  const registrationRequest = page.waitForRequest((request) =>
    request.url().endsWith("/auth/register"),
  );
  await page.getByRole("button", { name: "Complete Setup" }).click();
  const submittedRegistration = await registrationRequest;

  expect(submittedRegistration.postDataJSON()).toMatchObject({
    email: "new-owner@example.test",
    email_otp: "123456",
    email_verification_token: "test-registration-token",
  });
  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
});

test("password recovery requests a code and submits a strong replacement password", async ({ page }) => {
  let resetRequestPayload: Record<string, unknown> | undefined;
  await page.route(`${API}/auth/password-reset/request`, async (route) => {
    resetRequestPayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      json: {
        message: "If an active account matches this email, a reset code has been sent.",
        verification_token: "test-reset-token",
        expires_in_minutes: 15,
      },
    });
  });
  await page.route(`${API}/auth/password-reset/confirm`, async (route) => {
    await route.fulfill({
      json: { message: "Password reset successfully. You can now sign in." },
    });
  });

  await gotoInteractivePage(page, "/forgot-password");
  await page.getByLabel("Account email").fill("operator@example.test");
  await page.getByRole("button", { name: "Send reset code" }).click();
  expect(resetRequestPayload).toMatchObject({ email: "operator@example.test" });
  await expect(page.getByLabel("Email reset code")).toBeVisible();
  await page.getByLabel("Email reset code").fill("654321");
  await page.getByLabel("New password", { exact: true }).fill("NewStrongPassword2!");
  await page.getByLabel("Confirm new password").fill("NewStrongPassword2!");
  const confirmationResponse = page.waitForResponse((response) =>
    response.url().endsWith("/auth/password-reset/confirm"),
  );
  await page.getByRole("button", { name: "Reset password" }).click();
  const response = await confirmationResponse;
  expect(response.ok()).toBe(true);
  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });

  expect(response.request().postDataJSON()).toMatchObject({
    email: "operator@example.test",
    otp: "654321",
    verification_token: "test-reset-token",
    new_password: "NewStrongPassword2!",
  });
  await expect(page).toHaveURL(/\/login$/);
});

test("lab analytics offers aggregate CSV and print summaries", async ({ page }) => {
  await seedAuthenticatedLab(page, ["owner", "view_intakes"], "owner");
  await mockLabWorkspace(page);
  await page.route(`${API}/intakes/analytics**`, async (route) => {
    await route.fulfill({
      json: {
        period_days: 30,
        start_date: "2026-03-01",
        end_date: "2026-03-30",
        metrics: {
          intakes_registered: 4,
          reports_released: 2,
          payments_collected: 250.5,
          outstanding_balance: 1000,
          active_queue: 3,
          ready_queue: 1,
          average_turnaround_hours: 12.5,
        },
        daily_activity: [
          {
            date: "2026-03-01",
            intake_count: 2,
            reports_released: 1,
            payments_collected: 250.5,
          },
          {
            date: "2026-03-02",
            intake_count: 2,
            reports_released: 1,
            payments_collected: 0,
          },
        ],
        workflow: [{ status: "registered", count: 3 }],
        top_tests: [],
        recent_intakes: [
          {
            id: INTAKE_ID,
            accession_number: "ACC-PRIVATE",
            patient_name: "Sensitive Patient Name",
            status: "registered",
            intake_date: "2026-03-01T10:00:00Z",
            payment_status: "Partial",
            balance_due: 20,
          },
        ],
      },
    });
  });
  await page.addInitScript(() => {
    window.print = () => document.documentElement.setAttribute("data-print-requested", "true");
  });

  await gotoInteractivePage(page, "/dashboard");
  const dashboardHero = page.getByTestId("dashboard-hero");
  await expect(dashboardHero.getByRole("heading", { name: "Browser Test Laboratory" })).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      (await dashboardHero.boundingBox())?.height,
      `hero height at ${width}px`,
    ).toBeCloseTo(208, 0);
  }
  await expect(dashboardHero.getByRole("link")).toHaveCount(0);
  const commandSummary = page.getByRole("group", { name: "Command centre summary" });
  await expect(commandSummary).toContainText("4");
  await expect(commandSummary).toContainText("2");
  await expect(page.getByRole("region", { name: "Live operations" })).toContainText(
    /Active queue\s*3/,
  );
  await expect(page.getByRole("heading", { name: "Financial analytics" })).toBeVisible();
  await expect(page.getByRole("img", { name: /Daily recorded collections/ })).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain("lab-summary-");
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  const downloadedFile = await download.path();
  if (!downloadedFile) throw new Error("The lab summary CSV was not saved.");
  const csv = await readFile(downloadedFile, "utf8");
  expect(csv).toContain('"Payments collected","250.5"');
  expect(csv).toContain('"Date","Payments collected (INR)","New intakes","Reports released"');
  expect(csv).not.toContain("Sensitive Patient Name");

  await page.getByRole("button", { name: "Print / Save as PDF" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-print-requested", "true");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("region", { name: "Printable lab summary" })).toBeVisible();
  await expect(page.getByText("Sensitive Patient Name")).toBeHidden();
});

test("lab guide provides local workflow help without calling an AI service", async ({ page }) => {
  await seedAuthenticatedLab(page, ["owner", "view_intakes"], "owner");
  await mockLabWorkspace(page);
  await page.route(`${API}/intakes/analytics**`, async (route) => {
    await route.fulfill({
      json: {
        period_days: 30,
        start_date: "2026-03-01",
        end_date: "2026-03-30",
        metrics: {
          intakes_registered: 0,
          reports_released: 0,
          payments_collected: 0,
          outstanding_balance: 0,
          active_queue: 0,
          ready_queue: 0,
          average_turnaround_hours: null,
        },
        daily_activity: [],
        workflow: [],
        top_tests: [],
        recent_intakes: [],
      },
    });
  });

  const assistantRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/(assistant|chat|generate|openai|gemini|anthropic)(\/|\?|$)/i.test(request.url())) {
      assistantRequests.push(request.url());
    }
  });

  await gotoInteractivePage(page, "/dashboard");
  const operationsNavigation = page.getByRole("navigation", { name: "Operations links" });
  await expect(operationsNavigation).toBeVisible();
  await expect(operationsNavigation.getByRole("link").nth(0)).toHaveAccessibleName(
    "Patient Intakes",
  );
  await expect(operationsNavigation.getByRole("link").nth(1)).toHaveAccessibleName(
    "Archive Intakes",
  );
  await expect(operationsNavigation.getByText("Patient Intakes", { exact: true })).toBeVisible();
  await expect(operationsNavigation.getByText("Archive Intakes", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Browser Test Laboratory" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Command centre summary" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Financial summary" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Patient Intakes", exact: true })).toHaveAttribute(
    "href",
    "/intakes",
  );
  await expect(page.getByRole("link", { name: "Archive Intakes" })).toHaveAttribute(
    "href",
    "/history",
  );
  const workspaceTools = page.getByRole("navigation", { name: "Workspace tools" });
  const toolLinks = workspaceTools.getByRole("link");
  await expect(toolLinks).toHaveCount(3);
  await expect(toolLinks.nth(0)).toHaveAccessibleName("Lab Analytics");
  await expect(toolLinks.nth(1)).toHaveAccessibleName("Settings");
  await expect(toolLinks.nth(2)).toHaveAccessibleName("Billing");
  await expect(workspaceTools.getByRole("link", { name: "Settings" })).toHaveAttribute(
    "href",
    "/settings",
  );
  await expect(workspaceTools.getByRole("link", { name: "Billing" })).toHaveAttribute(
    "href",
    "/billing",
  );
  await expect(workspaceTools.getByRole("link", { name: "Lab Analytics" })).toHaveAttribute(
    "href",
    "/dashboard",
  );
  await expect(workspaceTools.getByRole("link", { name: "Lab Analytics" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const workspaceSidebar = page.getByRole("complementary", { name: "Workspace navigation" });
  const helpLauncher = workspaceSidebar.getByRole("button", { name: "Need Help?" });
  await expect(helpLauncher).toBeVisible();
  await helpLauncher.click();

  const dialog = page.locator("#lab-ai-guide-panel");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("p[title]")).toHaveText("No patient data. Workflow guidance only.");
  await expect(dialog.locator("p[title]")).toHaveCSS("white-space", "nowrap");
  await page.getByRole("button", { name: /what should i verify before releasing a report/i }).click();
  await expect(dialog.getByText(/cannot view or assess results/i)).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Open Archive Intakes" })).toHaveAttribute(
    "href",
    "/history",
  );

  await page.getByRole("textbox", { name: "Ask the Lab Workflow Agent" }).fill(
    "Can you interpret this patient result?",
  );
  await page.getByRole("button", { name: "Send" }).click();
  await expect(dialog.getByText(/cannot interpret clinical results/i)).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Open Archive Intakes" })).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Operations links" })).toHaveCount(1);
  expect(assistantRequests).toEqual([]);

  await page.locator("#lab-guide-language").selectOption("es");
  await expect(dialog).toHaveAttribute("lang", "es");
  await expect(dialog.locator("h2")).not.toHaveText("Lab Workflow Agent");
  await expect(dialog.locator("p[title]")).toHaveCSS("white-space", "nowrap");
  const guideLaunchers = page.locator('button[aria-controls="lab-ai-guide-panel"]');
  await expect(guideLaunchers).toHaveCount(2);
  await expect(guideLaunchers.nth(0)).not.toHaveAttribute("aria-label", "Need Help?");
  await expect(guideLaunchers.nth(1)).not.toHaveAttribute("aria-label", "Need Help?");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(
    workspaceSidebar.locator('button[aria-controls="lab-ai-guide-panel"]'),
  ).toBeFocused();
});

test("mobile workspace navigation is hidden until opened and closes after navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedAuthenticatedLab(page, ["owner", "view_intakes"], "owner");
  await mockLabWorkspace(page);
  await page.route(`${API}/intakes/analytics**`, async (route) => {
    await route.fulfill({
      json: {
        period_days: 30,
        start_date: "2026-03-01",
        end_date: "2026-03-30",
        metrics: {
          intakes_registered: 0,
          reports_released: 0,
          payments_collected: 0,
          outstanding_balance: 0,
          active_queue: 0,
          ready_queue: 0,
          average_turnaround_hours: null,
        },
        daily_activity: [],
        workflow: [],
        top_tests: [],
        recent_intakes: [],
      },
    });
  });

  await gotoInteractivePage(page, "/dashboard");
  const mobileNavigation = page.getByRole("navigation", { name: "Workspace links" });
  await expect(mobileNavigation).toHaveCount(0);

  const menuButton = page.getByRole("button", { name: "Open navigation" });
  await menuButton.click();
  const mobileDialog = page.getByRole("dialog", { name: "Mobile workspace navigation" });
  await expect(mobileDialog).toBeVisible();
  await expect(mobileDialog.getByRole("button", { name: "Close navigation" })).toBeFocused();
  const mobileLinks = mobileDialog.getByRole("link");
  await expect(mobileLinks.nth(2)).toHaveAccessibleName("Lab Analytics");
  await expect(mobileLinks.nth(3)).toHaveAccessibleName("Settings");
  await page.keyboard.press("Escape");
  await expect(mobileDialog).toHaveCount(0);
  await expect(menuButton).toBeFocused();

  await menuButton.click();
  await expect(mobileNavigation).toBeVisible();
  await mobileNavigation.getByRole("link", { name: "Patient Intakes" }).click();
  await expect(page).toHaveURL(/\/intakes$/, { timeout: 15_000 });
  await expect(mobileNavigation).toHaveCount(0);
});

test("patient intake submits patient, test, and billing data", async ({ page }) => {
  await seedAuthenticatedLab(page, ["view_intakes", "manage_intakes"]);
  await mockLabWorkspace(page);
  await page.route(`${API}/tests**`, async (route) => {
    await route.fulfill({
      json: [
        {
          id: TEST_ID,
          code: "CBC",
          name: "Complete Blood Count",
          department: "Hematology",
          price: 500,
          tat: "24 Hrs",
        },
      ],
    });
  });
  await page.route(`${API}/doctors`, async (route) => {
    await route.fulfill({ json: [] });
  });
  let intakePayload: Record<string, unknown> | undefined;
  await page.route(`${API}/intakes**`, async (route) => {
    if (route.request().method() === "POST") {
      const payload = route.request().postDataJSON() as Record<string, unknown>;
      intakePayload = payload;
      await route.fulfill({
        status: 201,
        json: {
          id: INTAKE_ID,
          lab_id: LAB_ID,
          accession_number: "BR-0001",
          patient_name: (payload.patient as { name: string }).name,
          patient_phone: "+919876543210",
          patient_age: 32,
          patient_gender: "M",
          priority: "Routine",
          test_ids: [TEST_ID],
          tests: ["CBC"],
          status: "registered",
          intake_date: "2026-01-01T10:00:00Z",
          payment_status: "Paid",
          payment_method: "UPI",
          discount_type: "none",
          discount_value: 0,
          gross_amount: 500,
          discount_amount: 0,
          net_amount: 500,
          paid_amount: 500,
          balance_due: 0,
        },
      });
      return;
    }
    await route.fulfill({ json: [] });
  });

  await gotoInteractivePage(page, "/intakes");
  await page.getByRole("button", { name: "New Intake" }).click();
  await page.getByLabel("Full Name").fill("Browser Patient");
  await page.getByLabel("Phone Number").fill("9876543210");
  await page.getByLabel("Age").fill("32");
  await page.getByLabel("Search Diagnostics").fill("CBC");
  await page.getByRole("button", { name: /Complete Blood Count/ }).click();
  await page.getByRole("button", { name: "Save Intake" }).click();

  await expect(
    page.getByRole("row").filter({ hasText: "Browser Patient" }),
  ).toBeVisible();
  expect(intakePayload).toMatchObject({
    patient: { name: "Browser Patient", age: 32 },
    clinical: { test_ids: [TEST_ID] },
    billing: { payment_status: "Paid", payment_method: "UPI" },
  });
});

test("authorized staff can release an approved report", async ({ page }) => {
  await seedAuthenticatedLab(page, ["release_reports", "manage_intakes"]);
  await mockLabWorkspace(page);

  const report = {
    id: "00000000-0000-4000-8000-000000000006",
    status: "approved",
    version_number: 1,
    amended_from_id: null,
    clinical_notes: "",
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-01T10:00:00Z",
    updated_by: "Browser Test Operator",
    reviewed_at: "2026-01-01T10:01:00Z",
    reviewed_by: "Browser Test Operator",
    approved_at: "2026-01-01T10:02:00Z",
    approved_by: "Browser Test Operator",
    released_at: null,
    released_by: null,
    history: [],
    intake: {
      id: INTAKE_ID,
      intake_status: "ready",
      accession_number: "BR-0001",
      patient_name: "Browser Patient",
      patient_age: 32,
      patient_gender: "M",
      patient_phone: "+919876543210",
      patient_email: null,
      patient_address: null,
      referring_doctor: null,
      referring_doctor_id: null,
      clinical_notes: null,
      intake_date: "2026-01-01T10:00:00Z",
      sample_collection_date: null,
    },
    lab: {
      id: LAB_ID,
      name: "Browser Test Laboratory",
      license_number: null,
      support_email: "lab@example.test",
      contact_phone: "+919876543210",
      website: null,
      logo_url: null,
      report_header_text: null,
      report_footer_text: null,
      director_name: "Lab Director",
      director_signature_url: null,
      address: { city: "Pune", state: "Maharashtra", country: "India" },
    },
    groups: [
      {
        lab_test_id: TEST_ID,
        code: "CBC",
        name: "Complete Blood Count",
        department: "Hematology",
        sample_type: "Whole Blood EDTA",
        parameters: [
          {
            id: "00000000-0000-4000-8000-000000000007",
            lab_test_id: TEST_ID,
            name: "Hemoglobin",
            unit: "g/dL",
            reference_value: "12 - 16",
            reference_low: "12",
            reference_high: "16",
            value_type: "numeric",
            is_required: true,
            result_value: "14",
            flag: "Normal",
          },
        ],
      },
    ],
  };
  await page.route(`${API}/reports/${INTAKE_ID}`, async (route) => {
    await route.fulfill({ json: report });
  });
  await page.route(`${API}/reports/${INTAKE_ID}/release`, async (route) => {
    await route.fulfill({
      json: {
        ...report,
        status: "released",
        released_at: "2026-01-01T10:03:00Z",
        released_by: "Browser Test Operator",
        verification_url: "https://example.test/verify",
        intake: { ...report.intake, intake_status: "completed" },
      },
    });
  });
  await page.route(`${API}/reports/${INTAKE_ID}/shares`, async (route) => {
    await route.fulfill({ json: [] });
  });
  await page.route(`${API}/doctors`, async (route) => {
    await route.fulfill({ json: [] });
  });

  await gotoInteractivePage(page, `/reports/${INTAKE_ID}`);
  await page.getByRole("button", { name: "Release report" }).click();

  await expect(page.getByText("released", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Print / Save as PDF" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Release report" })).toHaveCount(0);
  await expect(page.getByText("Read-only history.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create amended version" })).toHaveCount(0);

  await page.getByRole("button", { name: "Print / Save as PDF" }).click();
  const printDialog = page.getByRole("dialog", { name: "Print report preview" });
  await expect(printDialog.locator(".report-header")).toBeVisible();
  await expect(printDialog.locator(".report-footer")).toBeVisible();
  await expect(printDialog.getByText("g/dL", { exact: true })).toBeVisible();
  await expect(printDialog.getByText("12 - 16", { exact: true })).toBeVisible();

  await printDialog.getByLabel("Use pre-printed stationery").check();
  await expect(printDialog.locator(".report-header")).toHaveCount(0);
  await expect(printDialog.locator(".report-footer")).toHaveCount(0);
  await expect(printDialog.locator(".report-verification")).toBeVisible();
  await expect(printDialog.getByRole("img", { name: "QR code to verify this released report" })).toBeVisible();
  await expect(printDialog.getByLabel("Top reserved space (mm)")).toHaveValue("35");
});
