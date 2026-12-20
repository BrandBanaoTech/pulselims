"# pulselims"

## Google sign-in configuration

Configure the same Google OAuth Web client ID in both applications:

- Backend `.env`: `GOOGLE_CLIENT_ID=<your-web-client-id>`
- Frontend `.env.local`: `NEXT_PUBLIC_GOOGLE_CLIENT_ID=<your-web-client-id>`

Add each frontend deployment origin to the OAuth client's authorized JavaScript origins in Google Cloud Console. Google sign-in remains unavailable until both settings are configured.

## Lab access security

Tenant data APIs authorize against the user's active lab membership and permission set. The supported permission roles are `owner`, `admin`, `reviewer`, and `staff`; `X-Lab-ID` is only a context hint and must match the server-side active lab. Requests for another lab are denied even when the lab exists.

Report templates require `read_lab_settings` and are returned in the caller's active lab context; fixture lab IDs are never exposed as another tenant's context.

Password sign-in uses a password plus an email verification code. Privileged accounts cannot use Google sign-in to bypass that second factor; platform-admin web sign-in also requires an email code. Logging out and resetting a password increment the account's token version to revoke previously issued sessions.

## Team and access

Owners can invite staff and reviewers, and are the only role allowed to grant the admin role. Admins can manage staff and reviewers but cannot manage administrators or transfer ownership. Reviewers can submit reports for review; admins and owners approve and release them. Staff can manage intake work but cannot approve reports or manage users. Membership changes are checked on each API request, so suspension or removal revokes access immediately. Invitation codes are one-time, expire after 15 minutes, and are invalidated after five failed attempts. Access changes are recorded in the lab access audit history.

The settings page's **Team & Access** tab sends email invitations. New members verify the invitation email, choose a strong password, and provide a mobile number with a country calling code; existing accounts keep their existing credentials. Configure `GOOGLE_MAIL_WEBHOOK`, `GOOGLE_MAIL_TOKEN`, and the public frontend `FRONTEND_URL` before enabling invitations.

The current account model supports one active laboratory workspace per user. Invitations to an account already active in another lab are rejected rather than silently switching its tenant. India is the initial default for phone entry and lab timezone (`+91`, `Asia/Kolkata`); international calling codes and per-lab timezones are supported. The laboratory application interface remains English-only; country-specific compliance workflows are not included.

## Referring doctors, report sharing, and patient portal

Manage each laboratory's doctor directory in **Settings → Referring Doctors** and select a doctor when registering or updating an active intake. Specimens progress through registered, collected, received, processing, verification, and ready. Ready means the approved report still needs release or the balance is unpaid; an intake enters History only after report release and payment settlement. Patient/test details remain editable while registered or processing. Pre-release cancellation is irreversible and is also archived in **History**. History supports search by patient, accession/barcode, phone, test, or referring doctor, plus status and activity-date filters. Patient email is optional at registration but must be on record for patient-portal access; the protected-share dialog can collect a delivery email without changing a completed intake. Reports are not matched by phone number.

Reports move through draft, reviewed, approved, and released states. Each version records its creator and a timestamped change/approval history. Approval moves the intake to Ready; release marks delivery, and the intake becomes completed only when its balance is settled. Only released versions can be printed or shared; released content and its saved results, units, and reference intervals are immutable. Corrections create a new draft version, and releasing it revokes earlier share links. Staff must confirm patient authorization for each share. The recipient receives a one-time email code; report verification codes expire after 15 minutes, patient sign-in codes after 10 minutes, and report links after seven days. Lab staff can revoke report links. Doctor links allow a written review to be sent back to the lab. The WhatsApp action is user-initiated (`wa.me`) and includes only the protected URL; it never includes report content or the access code. The access code is still delivered by email, including when sharing via WhatsApp. No WhatsApp or SMS provider is configured or required.

Released reports include a QR code in the printed footer. It opens a privacy-safe authenticity check signed over the released report version and results; verification displays only the laboratory, version, and release time, never patient details or report results. A changed or unavailable report version fails verification. **Print / Save as PDF** opens a live A4 preview with controls for the lab header and report footer. Pre-printed stationery mode reserves adjustable top and bottom space, suppresses the digital branding, and keeps the verification QR visible. Results, units, and reference intervals come from the immutable released version; missing numeric metadata is flagged for correction through an amended version rather than guessed.

Balance collections are recorded with amount, method, collector, and timestamp in the same transaction that updates the intake balance. The collection history is available from the payment modal. The dashboard's 7/30/90-day analytics are laboratory-scoped and use recorded collection events; older payments are not backfilled because their collection dates and collectors are not available.

The **Lab Workflow Agent** is a local, rules-based helper for specimen intake, report review, analytics, billing, and settings. It supports the same languages as the public documentation; non-English assistant copy is a machine-translated draft and should be reviewed by fluent laboratory staff. The assistant code is loaded only when opened, and only the selected language catalog is loaded. It does not use a generative model, call an external AI service, access patient records, or make changes. Do not enter patient identifiers or results; clinical interpretation and treatment decisions remain with authorized clinicians.

## Plans, subscriptions, coupons, and platform administration

The public `/pricing` page reads active INR plans from `/api/v1/billing/plans` and is server-rendered with a short cache; the browser retries the API if server-side loading fails. New labs receive a 14-day full-access trial. Existing labs receive a 14-day trial starting when the trial migration is applied. After the trial, the workspace remains readable but lab changes are blocked until the owner submits a subscription request and a platform administrator manually verifies payment and activates the plan. Owners can still access **Billing** and delete their lab; reviewers can continue safe review-presence heartbeats. A workspace owner can request one plan at a time, check a coupon, and submit a subscription request. Prices and discounts are recalculated by the API and saved as a request snapshot. Coupon validity, eligible plan, dates, and redemption limits are checked server-side. Payment references are manually recorded after independent verification; no in-app invoice generation, card data, payment gateway, automatic charge, or automatic renewal is implemented. Share payment instructions and issue invoices through your established business process.

Platform administrators manage plans, coupons, the master test catalog, pending requests, and a billing audit from a local-only console at `/platform-admin`. Its analytics include account/workspace growth, report activity, verified subscription collections, pending subscription value, and estimated monthly recurring revenue; platform analytics can be downloaded as CSV. Catalog managers can create and edit tests and parameters, preview JSON imports before applying them, and export the catalog as JSON. Deleting a test linked to a laboratory catalog is blocked. The console requires an active platform-admin account, password, email OTP, and a 15-minute bearer session held in browser memory. To use it locally, run the frontend development server with `ADMIN_PORTAL_LOCAL_ONLY=true` and point `NEXT_PUBLIC_API_URL` at the intended API. Production Next.js builds always return 404 for this portal, even if the flag is mistakenly set. Configure the API's `ADMIN_PORTAL_ORIGINS` with the exact local origins in use. The legacy backend-rendered `/admin` console is disabled unless both `DEBUG=true` and `ADMIN_PORTAL_ENABLED=true` and the request arrives over loopback; never enable those settings in a hosted environment.

The local console is intentionally not an administration website to deploy. The authenticated `/api/v1/platform-admin` endpoints are the minimal hosted control API needed for the local console to manage live records; they do not serve admin HTML. Keep the frontend local-only flag unset in production. Subscription collection figures count verified paid events only; patient billing is excluded, and recurring revenue is an estimate based on active paid subscriptions. Review administrator account access and the billing audit routinely. Configure actual commercial prices and coupon policy before publishing plans; the database does not seed assumed prices.

Sample labels use the lab-unique accession number as a Code 128 barcode and can be printed from an active intake's action menu. Standard USB barcode scanners work as keyboard input in the active queue and History search fields. The turnaround clock starts when a sample is received and uses the longest configured test TAT; approaching (within two hours) and overdue alerts appear in the active queue.

## Independent patient portal

The patient portal is a standalone Next.js application in `patient-portal/`, with its own build, deployment, and API entry point. Deploy it on a separate origin such as `https://portal.example.com`; it does not load into the laboratory frontend. The lab frontend's `/patient-portal` path redirects to the standalone portal. Set `PATIENT_PORTAL_URL` in the lab frontend deployment to that portal origin. For local development, the redirect defaults to `http://localhost:3001`.

The portal frontend uses `NEXT_PUBLIC_API_URL` (for example, `https://portal-api.example.com/api/v1`) to access a dedicated FastAPI entry point: `app.patient_portal_main:app`. Build the standalone frontend with `docker build --build-arg NEXT_PUBLIC_API_URL=https://portal-api.example.com/api/v1 -t pulselims-patient-portal ./patient-portal`. Deploy the API as a separate service/container with its own CPU, memory, and request-concurrency limits, while using the same database and signing/email secrets as the main API. It exposes only `/api/v1/patient-portal/*` and health checks, so patient requests do not consume the lab API process capacity. Keep its database connection/resource limits conservative: both services still share the database, and portal report queries can affect database load. Use provider-level limits and monitor database performance; add a read replica for report reads if portal volume warrants it.

Configure the portal API's `ORIGINS` with only the standalone portal's exact HTTPS origin. Keep its `DATABASE_URL`, `SECRET_KEY`, `ALGORITHM`, `GOOGLE_MAIL_WEBHOOK`, and `GOOGLE_MAIL_TOKEN` aligned with the main API so portal sessions, OTPs, patient records, and email delivery remain consistent. Do not expose the main API as the portal frontend's API target. Rate limits use in-memory state per process: multiple workers or instances each get independent limits. Until shared storage is configured, use a single API worker and a single instance if those limits are relied on for abuse protection.

For local development, run the dedicated API from `backend` with `.venv\Scripts\python.exe -m uvicorn app.patient_portal_main:app --host 127.0.0.1 --port 8001 --workers 1`. Run the portal app from `patient-portal` with `npm run dev -- --port 3001`. The development server proxies `/api/v1/*` requests to the local portal API, so browser CORS settings do not need to be changed. For direct cross-origin API access, configure the API's `ORIGINS` with the portal's exact origin. The lab app's `/patient-portal` path redirects to this standalone app. Patients request an email code and view released reports registered to that verified email, together with historical result trends where units match. Sessions last 30 minutes and are revoked on sign-out. Trends are descriptive only and must not be used as diagnosis or treatment advice.

## Multilingual documentation and performance

The public guide is available at `/docs` in English and at `/docs/<locale>` for the 22 scheduled Indian languages, plus Dzongkha, Sinhala, Burmese, Dhivehi, Pashto, Spanish, French, Arabic, Portuguese, Simplified Chinese, Japanese, Swedish, Russian, German, Korean, and Indonesian. Nepali is already one of the scheduled Indian languages. Non-English content is machine-translated draft material, visibly marked for fluent laboratory review and excluded from search indexing until reviewed. Change a locale's `status` in `frontend/src/app/docs/locales.ts` to `reviewed` only after a qualified reviewer signs off. Set `NEXT_PUBLIC_SITE_URL` to the canonical HTTPS frontend URL to emit absolute canonical and `hreflang` metadata; these links are omitted rather than pointing to localhost when the variable is unset.

Documentation locales are generated as static pages; they do not call a translation service or add translation libraries to the laboratory UI bundle. Vercel can serve these pages and assets from its CDN, while patient/report APIs remain on the configured backend. Static-page speed does not guarantee fast API responses: a Render free web service may spin down between requests, and database distance or contention affects all API users. Measure real-user performance on the deployed URLs, keep the database near the API region, and use an always-on API plan if predictable response time is required.

`.github/workflows/ci.yml` audits backend and frontend dependencies, runs backend tests and migration checks, and runs frontend lint/browser/build and standalone portal build checks. It is a CI workflow, not a deployment workflow. The remote repository reported no GitHub Actions workflows or runs when checked; Vercel and Render may still deploy through their Git integrations, but their project settings, production URLs, and deploy status must be verified in those providers. Configure the providers to deploy only the intended branch and require the CI check before production promotion.

## Launch configuration

Set `DEBUG=false`, set `ORIGINS` to the exact HTTPS frontend origins, configure `FRONTEND_URL` to the canonical HTTPS frontend URL, and use a unique `SECRET_KEY` of at least 32 bytes with `ALGORITHM=HS256` (or `HS384`/`HS512`). Configure forwarded client IP handling only for trusted proxies. Use unique production secrets and a managed database with encrypted transport and backups. Rate limits are process-local and are not a distributed abuse control; configure shared rate-limit storage before scaling beyond one API worker and instance. Review applicable Indian DPDP and clinical-laboratory requirements with qualified compliance counsel before processing real patient data. This repository does not by itself establish regulatory certification or production readiness.

Set `NEXT_PUBLIC_CONTACT_EMAIL` in the frontend environment to the approved public pricing/contact address. The pricing page uses it for the `Contact us` action when plans cannot be loaded or none are published; do not use a private staff email.

## Operational checks

The API exposes `/health` as a database-independent liveness check and `/health/ready` as a readiness check that executes `SELECT 1`; readiness returns HTTP 503 when the database is unavailable. API responses include an `X-Request-ID`. Unexpected server errors are logged as JSON events containing that ID, the route template, method, and exception type. SQLite database errors also include the SQLite driver message and error code/name when available; SQL statements and bound parameters are not logged.

Run backend API and isolated SQLite backup/restore tests from `backend`:

```powershell
python -m unittest discover -s tests
```

The SQLite restore test copies a temporary test database into a separate restored file, then verifies restored rows, SQLite integrity, and foreign-key consistency. It never uses the configured application database. For managed production databases, periodically rehearse provider-native backup restoration into an isolated staging database and verify application-level data there; this local SQLite test is not a substitute for that exercise.

Run browser tests from `frontend` after installing the Chromium browser once:

```powershell
npm.cmd exec -- playwright install chromium
npm.cmd run test:e2e
```

The browser suite mocks API responses and does not send emails or modify shared lab data. Error monitoring is currently internal structured application logging only; no third-party monitoring provider is configured.

Apply database changes before deploying the backend:

```powershell
cd backend
alembic upgrade head
```

Commit and push each Alembic revision with the application change that needs it. The authentication challenge migration creates the table required for one-time, attempt-limited email codes; apply it before deploying the backend version that uses it. Run `alembic upgrade head` from the committed release artifact as the deployment's pre-deploy/release command, with `DATABASE_URL` pointing to the target database; do not apply uncommitted local revisions to production or use `alembic stamp head` to skip unapplied changes. Back up production first and test the upgrade against a staging copy. Keep migrations backward-compatible with the currently running app when possible; split breaking schema changes into expand-and-contract releases. CI smoke-tests the complete migration chain on SQLite, but staging on the production database engine is still required.
