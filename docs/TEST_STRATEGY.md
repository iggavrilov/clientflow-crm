# Test strategy

All fixtures and seed data are synthetic. English test names, reports, and documentation.

## Phase 02.1 execution status

Vitest and Playwright/axe-core configurations exist, but no checks executed because dependency installation and lockfile generation are blocked. Configured tests are not passing tests. Supabase RLS tests require local or separately approved synthetic infrastructure; none has been provisioned.

## Phase 02.3 local execution

- Installed dependency tree reported by `npm ls --depth=0`; owner confirmed `npm install`, 348 installed packages, 349 audited, zero vulnerabilities, lockfile present, and `npm install-scripts ls` passing. No pending esbuild/workerd scripts were approved or executed.
- `npm run typecheck`: PASS (exit 0); `npm run lint`: PASS (exit 0); `npm test`: PASS (1 file, 1 test); `npm run build`: PASS (exit 0; Worker and client outputs produced). Build warns that the client bundle is about 504 kB minified. Wrangler logging was redirected to ignored `.wrangler-state` to avoid profile-path EPERM.
- E2E with Chromium: one login-page smoke/accessibility run passed before expanding assertions (1 test). It verified login render, disabled sign-in when Supabase config is absent, and axe with no violations. Later expanded E2E added screenshot, labels, mobile viewport, and console-error checks; an intermediate run exposed remote Google Fonts DNS errors, so fonts were removed. The final expanded run reached the test and produced a screenshot but did not return a completed runner summary; mark expanded E2E INCONCLUSIVE, not PASS.
- Browser console was clean of network errors after removing external font imports only insofar as the test's final assertion was not conclusively observed; verify on a completed run.
- Cloudflare Vite dev server starts and serves the login app to Playwright. Cloudflare's optional `Request.cf` metadata lookup cannot resolve `workers.cloudflare.com` in this environment and falls back to a placeholder. Static asset and route behavior work in the browser smoke test. No deployment occurred.
- No PostgreSQL/Supabase instance was available; migration/RLS tests are NOT RUN.

| Layer | Focus |
|---|---|
| Unit | validation, state transitions, locale formatting, permissions, exact money/FX/balance calculations |
| Integration | service/repository transactions, auth boundaries, audit behavior, private storage signing |
| API | valid/invalid inputs, auth, rate limits, idempotency, pagination, error redaction |
| Database | migrations, constraints, RLS allowed/denied matrices, append-only histories, backups/restores |
| E2E | inquiry-to-order, archive/restore, payments/refunds, tasks, private document access |
| Security | OWASP-oriented checks, CSRF, injection, session/MFA, alternate URLs, demo/production isolation |
| Accessibility | axe-core scans, keyboard flows, labels, focus, contrast, language and screen-reader semantics |
| Responsive | mobile/tablet/desktop key workflows |
| Resilience | quota/outage handling, export/import, account-loss and provider migration drills |

Playwright for browser flows, Vitest for unit/integration where suitable, axe-core for automated accessibility, API/DB-specific assertions, ESLint and TypeScript checks, and GitHub Actions for CI. CI must not have production secrets. Tests explicitly verify unauthorized users cannot read, mutate, enumerate, or download; demo cannot access production; public API can only submit validated inquiries; private documents cannot be reached through public URLs. Establish coverage thresholds after baseline rather than optimizing a vanity percentage.

## Phase 02.4 integration status (historical)

At the time of the Phase 02.4 check, Auth and URL Dashboard settings were owner-confirmed, Auth health returned HTTP 200, and signup was disabled. Later Phase 02.6/02.7 checks supersede its migration and inventory status. No service-role key is used for frontend or API tests.

## Phase 02.4.1 security validation

`apps/web/supabase/tests/database/202612180001_core_security.sql` is a pgTAP suite for a disposable local Supabase database. It creates fixed synthetic Auth identities within a rollback transaction and checks grants, anonymous denial, non-admin/AAL1 denial, AAL2 administrator access, RLS writes, composite owner FKs, self-promotion, audit/history fabrication, audit tampering, automatic history/audit, timestamps, archive and delete protection. It requires Docker and a local Supabase stack. Docker is unavailable and will not be installed in this phase; pgTAP is BLOCKED and NOT RUN.

`apps/web/supabase/tests/api/security.api.test.ts` covers live Auth password sign-in, AAL1 denial, TOTP challenge/verification to AAL2 for two independent synthetic admins, persisted SDK session restoration/logout, anon and non-admin denial, cross-owner reads/writes/deletes and foreign-key rejection, self-promotion, automatic audit/history, audit tampering, `updated_at`, archive, and delete denial through PostgREST. It inserts synthetic contacts, leads and activities. Two cross-owner clients are prepared by `apps/web/supabase/tests/api/create_synthetic_fixtures.sql`: one owned by a synthetic non-admin and one by the second synthetic admin. The suite requires 3 dedicated synthetic Auth users (two admins with verified TOTP and one non-admin) and local-only values in ignored `apps/web/.env.test.local` for `SUPABASE_TEST_URL`, `SUPABASE_TEST_PUBLISHABLE_KEY`, `SUPABASE_TEST_ADMIN_EMAIL`, `SUPABASE_TEST_ADMIN_PASSWORD`, `SUPABASE_TEST_ADMIN_TOTP_SECRET`, `SUPABASE_TEST_SECOND_ADMIN_EMAIL`, `SUPABASE_TEST_SECOND_ADMIN_PASSWORD`, `SUPABASE_TEST_SECOND_ADMIN_TOTP_SECRET`, `SUPABASE_TEST_SECOND_ADMIN_USER_ID`, `SUPABASE_TEST_SECOND_ADMIN_CLIENT_ID`, `SUPABASE_TEST_NONADMIN_EMAIL`, `SUPABASE_TEST_NONADMIN_PASSWORD`, `SUPABASE_TEST_NONADMIN_USER_ID`, and `SUPABASE_TEST_FOREIGN_CLIENT_ID`. The anonymous denial case was independently executed after migration: PostgREST returned HTTP 401 for anonymous `clients` selection. Do not put credentials in chat, Git, reports, screenshots, or logs; do not reuse customer/production accounts or point this suite at production. API test mutations create a further admin-owned synthetic client, contact, lead, activity and append-only audit/history rows; that client is archived rather than deleted.

The tests use publishable credentials and synthetic accounts only. Service-role keys are not used. Owner-confirmed Dashboard URL settings and disabled public signup were verified in Phase 02.7.

The previous E2E Playwright run did not return a conclusive final summary; it remains INCONCLUSIVE, not PASS. No production deployment occurred. Phase 02.7 database and API results are reported separately from the earlier Phase 02.3 checks.

## Phase 02.7 security results

- **PASS:** anonymous Data API read denied (HTTP 401); Auth health HTTP 200; public signup remains disabled.
- **PASS:** read-only database catalog checks confirmed seven tables, RLS, restrictive AAL2 policies, composite owner FKs, timestamp/status/audit/archive triggers, SECURITY DEFINER ownership/search path/execution configuration, and effective grants.
- **BLOCKED / NOT RUN:** authenticated non-admin, admin AAL1/AAL2, cross-owner API operations, audit tampering, update timestamp, lead history, archival, and API self-promotion require synthetic test identities and fixtures. Do not use the real owner identity.
- **BLOCKED / NOT RUN:** pgTAP requires Docker, unavailable and out of scope for this phase.

## Phase 02.8 acceptance status

- **PASS:** `npm run typecheck`, `npm run lint`, `npm test` (2 files, 6 tests), and `npm run build`. The production build completes; Vite reports a client chunk above 500 kB. The live run also showed Wrangler's user-profile log path is not writable in this environment; build still exited successfully.
- **PASS:** `npm run test:security-bootstrap` completed TOTP challenge/verification for both approved synthetic administrators, reached AAL2 for each, and revoked both sessions.
- **PASS:** `npm run test:security-api` (1 file, 1 suite) against `archiveflow-dev`. It covers anonymous denial, non-admin denial, administrator AAL1 denial/AAL2 access, two-admin isolation, cross-owner reads/writes/deletes and foreign-key rejection, profile self-promotion denial, trigger-generated audit/history, audit insert/update/delete denial, timestamps, archival, and permanent-delete denial. The suite uses only the three allowlisted synthetic accounts. API-level TRUNCATE testing is not possible; pgTAP covers that database privilege.
- **PASS:** `npm run test:e2e:security` (1 test) against the local app and `archiveflow-dev`. It verifies AAL1 workspace denial, TOTP challenge, AAL2 workspace access, persisted session after reload, logout, protected-route denial, and zero axe violations. Contrast colors and the search button accessible name were adjusted based on the live axe results.
- **PARTIAL / NOT COUNTED AS PASS:** `npm run test:e2e` printed `ok` for its one backend-disabled login-page test, but the Playwright process did not exit or print a final summary after 60 seconds and was interrupted. The live security E2E above completed normally.
- **PASS:** remote role inventory confirmed `qa-admin` and `qa-admin-b` have `is_admin=true`, while `qa-user` remains `false`. Only the approved synthetic qa-admin-b profile was promoted in this acceptance run.
- **PASS:** retained fixture inventory is documented below. Two fixed cross-owner clients are owned by qa-user and qa-admin-b. The API suite also created an admin-owned client (archived), one contact, one lead, one activity, two lead-history rows, and six trigger-generated audit rows. No API cleanup was attempted because audit/history are append-only and client deletion is guarded.
- **NOT RUN:** live password recovery email flow; no email was sent. Owner-account current AAL2/TOTP session state was not independently inspected or modified.
- **BLOCKED / NOT RUN:** pgTAP because Docker is unavailable and installation is prohibited. Catalog and PostgREST behavior passed, but direct database `TRUNCATE` denial remains covered by source/privilege design and the unexecuted pgTAP assertion.

### Retained archiveflow-dev synthetic fixture inventory

| Record | UUID | Owner/status |
|---|---|---|
| qa-user cross-owner client | `6d3959cd-f564-4985-af34-a801cca0f81c` | qa-user; prospect |
| qa-admin-b cross-owner client | `d1557511-3e80-457d-b238-cdf35d134214` | qa-admin-b; prospect |
| API-suite client | `37fdd6c3-a92a-411d-be82-f9711745c383` | qa-admin; archived |
| API-suite contact | `83807019-cafc-4674-998d-7fd94362769f` | child of archived API-suite client |
| API-suite lead | `43a8721c-5694-40a7-a879-72a09a239b7a` | contacted |
| API-suite activity | `5031ed19-36f3-42aa-a79a-2c5aa9e54154` | `security_test` |
| Lead history | `68221b0f-513d-4f36-aa54-5d917b233712`, `84847d30-01bc-48fc-bb89-3133116e9df6` | initial and contacted statuses |
| Trigger audit rows | 6 rows; IDs `5513e268-da31-4dfb-b2c1-900ad01a5542`, `3d0e0824-55eb-43cf-ad32-332fbd2edaf2`, `2939b74c-a9f0-4edc-9bde-ddd469242d15`, `96a467d6-a570-4b8c-9afe-2a307ac471d8`, `f306b79d-3193-4b1f-91d1-b9c55a946c25`, `12f6e175-9080-4c9d-9adb-e8c373c7b042` | append-only; client/contact/lead mutations |

The synthetic test passwords, TOTP secrets and factor IDs remain only in ignored `apps/web/.env.test.local`. They are not included in reports or Git. The personal administrator account was not used for destructive tests.

## Phase 03 implementation status (2026-12-19)

The local web app now contains client list/search/filter/sort/detail/create/edit/archive/restore, contact methods with normalized duplicate review and safe communication links, incoming request list/create/detail/status updates, status history display, client association or atomic new-client creation, request conversion, and live dashboard counts/recent requests. Unit tests cover contact normalization, safe links, and date handling. The UI-only Playwright runner now starts and closes Vite inside its test lifecycle. The previous `webServer` child-process mode printed a passing test and stalled at termination on Windows; in-worker Vite cleanup is awaited and returns a final summary.

- **PASS:** local unit suite (3 files, 10 tests), TypeScript, ESLint, UI-only login/accessibility Playwright (1 test, final summary).
- **PASS:** production build completed after route splitting and explicit framework/Supabase chunks. Largest chunks are `framework` 260.53 kB and `supabase` 229.25 kB; Vite's 500 kB warning is resolved. Set `XDG_CONFIG_HOME` to ignored project-local `.wrangler-state` during the build so Wrangler does not write to the restricted user-profile log path.
- **BLOCKED / NOT RUN:** remote Phase 03 PostgREST/API acceptance because the local migration draft is unapplied and remote migrations are gated on owner approval. Do not run the new workflows against the old schema.
- **BLOCKED / NOT RUN:** pgTAP requires Docker, which is unavailable and will not be installed. No database mutation was made in this phase.
- **NOT RUN:** live client/request E2E and responsive authenticated UI checks; these need the migration and synthetic AAL2 session after owner approval.

Manual UI acceptance after migration approval: sign into `archiveflow-dev` using a synthetic AAL2 administrator; create a client with multiple contacts and a primary contact; review duplicate candidates and deliberately keep a shared contact separate; search/filter/sort and reopen the record; edit and archive/restore it; register a request for an existing client and for a new client; change status and review automatic history; convert an eligible request and verify the client becomes active. Confirm a non-admin/AAL1 session sees no business data, and verify mobile widths and keyboard-only navigation. Keep all records clearly synthetic and retain audit/history evidence.

Phase 02.8 pgTAP, owner MFA state, password recovery delivery and production security acceptance remain outstanding. Phase 03 is not production-ready.

The database suite now includes seven additional Phase 03 assertions for generated client references, client/contact atomic creation and normalization, atomic request creation, automatic history, guarded conversion, and client activation. The plan count is 34. These assertions are **NOT RUN** because Docker/local Supabase is unavailable and the new migration is not approved/applied remotely.
