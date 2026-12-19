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

`apps/web/supabase/tests/api/security.api.test.ts` covers live Auth password sign-in, MFA AAL1 denial and TOTP challenge/verification to AAL2, anon and non-admin denial, cross-owner read/write and foreign-key rejection, profile self-promotion, automatic audit/history, audit tampering, `updated_at`, archive, and delete denial through PostgREST. This API suite does not require Docker, but it requires dedicated synthetic users: one admin with verified TOTP, one non-admin, and a synthetic client owned by the non-admin. The anonymous denial case was independently executed after migration: PostgREST returned HTTP 401 for anonymous `clients` selection. The remaining suite is BLOCKED pending owner-created synthetic accounts and local-only test values in ignored `apps/web/.env.test.local` for `SUPABASE_TEST_URL`, `SUPABASE_TEST_PUBLISHABLE_KEY`, `SUPABASE_TEST_ADMIN_EMAIL`, `SUPABASE_TEST_ADMIN_PASSWORD`, `SUPABASE_TEST_ADMIN_TOTP_SECRET`, `SUPABASE_TEST_NONADMIN_EMAIL`, `SUPABASE_TEST_NONADMIN_PASSWORD`, `SUPABASE_TEST_NONADMIN_USER_ID`, and `SUPABASE_TEST_FOREIGN_CLIENT_ID`. Do not put credentials in chat, Git, reports, screenshots, or logs; do not reuse the real owner account or production/customer data. The API suite is prepared but NOT RUN beyond the anonymous probe.

The tests use publishable credentials and synthetic accounts only. Service-role keys are not used. Owner-confirmed Dashboard URL settings and disabled public signup were verified in Phase 02.7.

The previous E2E Playwright run did not return a conclusive final summary; it remains INCONCLUSIVE, not PASS. No production deployment occurred. Phase 02.7 database and API results are reported separately from the earlier Phase 02.3 checks.

## Phase 02.7 security results

- **PASS:** anonymous Data API read denied (HTTP 401); Auth health HTTP 200; public signup remains disabled.
- **PASS:** read-only database catalog checks confirmed seven tables, RLS, restrictive AAL2 policies, composite owner FKs, timestamp/status/audit/archive triggers, SECURITY DEFINER ownership/search path/execution configuration, and effective grants.
- **BLOCKED / NOT RUN:** authenticated non-admin, admin AAL1/AAL2, cross-owner API operations, audit tampering, update timestamp, lead history, archival, and API self-promotion require synthetic test identities and fixtures. Do not use the real owner identity.
- **BLOCKED / NOT RUN:** pgTAP requires Docker, unavailable and out of scope for this phase.

## Phase 02.8 acceptance status

- **PASS:** `npm run typecheck`, `npm run lint`, and `npm test` pass. Unit tests: 2 files, 6 tests. `npm run build` succeeds; Wrangler emitted a log-file permission warning during the build and Vite reports a >500 kB client chunk warning.
- **PASS:** Playwright UI login/protection/accessibility check passes (1 test, axe reports no violations). It runs with the React/Vite UI test configuration and backend credentials disabled; it verifies login rendering, disabled recovery when Auth is unconfigured, and direct `/clients` route denial without a session. It does not exercise Cloudflare plugin startup, live Auth, or MFA. The normal Cloudflare-backed Playwright startup timed out in Wrangler plugin setup; this is not counted as a pass.
- **PASS:** date/greeting unit tests verify `Europe/Chisinau` formatting for Saturday, 19 December 2026 and night/morning/day/evening ranges. Date and greeting are no longer hardcoded.
- **PASS (source/config review only):** UI shell is conditional on a session, AAL2, and admin profile; DB migration has restrictive AAL2 gates. Owner reports that they saw the workspace. Actual owner-session assurance, factor enrollment, persistence/reload, logout and protected route behavior after logout are not independently verified.
- **NOT RUN:** password recovery email flow; no email was sent. The implementation redirects to the current app origin and returns a generic success message on a successful request.
- **BLOCKED / NOT RUN:** authenticated PostgREST suite (`apps/web/supabase/tests/api/security.api.test.ts`). It needs two synthetic users (AAL2 admin with verified TOTP and non-admin) and a non-admin-owned client fixture. No remote test identities/fixtures were created pending owner approval. The suite creates an admin-owned synthetic client and lead and append-only audit/history events; it archives the client and cannot delete these records through the normal API. Keep a dedicated test dataset and record retained fixture IDs for cleanup through a separately approved owner SQL action.
- **BLOCKED / NOT RUN:** pgTAP because Docker is unavailable and installation is prohibited.

The owner must approve remote synthetic identities and the foreign-owned fixture before any such creation. Never use the owner account for destructive tests or place test passwords/TOTP secrets in chat, Git, screenshots or logs. Store them only in ignored `apps/web/.env.test.local` on the owner-controlled machine.
