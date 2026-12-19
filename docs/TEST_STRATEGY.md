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

## Phase 02.4 integration status

The owner confirms Auth and URL Dashboard settings, and the Auth health endpoint returned HTTP 200 during Phase 02.6. The Auth settings endpoint confirmed signup disabled. No migration has been applied. Full existing database-object inventory and remote migration history still need inspection. Direct anonymous/non-admin/admin API checks and live MFA behavior remain NOT RUN. No service-role key is used for frontend or API tests.

## Phase 02.4.1 security validation

`apps/web/supabase/tests/database/202612180001_core_security.sql` is a pgTAP suite for a disposable local Supabase database. It creates fixed synthetic Auth identities within a rollback transaction and checks grants, anonymous denial, non-admin/AAL1 denial, AAL2 administrator access, RLS writes, composite owner FKs, self-promotion, audit/history fabrication, audit tampering, automatic history/audit, timestamps, archive and delete protection. Run with `npm run test:security-db` after `supabase start` and `supabase db reset`; this requires a local container runtime (Docker), currently unavailable and explicitly not to be installed in Phase 02.6. CLI 3.7.0 is now installed project-locally. This suite requires the local Supabase stack and is NOT RUN.

`apps/web/supabase/tests/api/security.api.test.ts` covers live Auth password sign-in, MFA AAL1 denial and TOTP challenge/verification to AAL2, anon and non-admin denial, cross-owner read/write and foreign-key rejection, profile self-promotion, automatic audit/history, audit tampering, `updated_at`, archive, and delete denial through PostgREST. This API suite does not require Docker, but it does require a dedicated disposable Supabase database with the migration applied and synthetic users: one administrator with verified TOTP, one non-admin, and a synthetic client owned by a different test user. Put only local test values in ignored `apps/web/.env.test.local` for `SUPABASE_TEST_URL`, `SUPABASE_TEST_PUBLISHABLE_KEY`, `SUPABASE_TEST_ADMIN_EMAIL`, `SUPABASE_TEST_ADMIN_PASSWORD`, `SUPABASE_TEST_ADMIN_TOTP_SECRET`, `SUPABASE_TEST_NONADMIN_EMAIL`, `SUPABASE_TEST_NONADMIN_PASSWORD`, `SUPABASE_TEST_NONADMIN_USER_ID`, and `SUPABASE_TEST_FOREIGN_CLIENT_ID`, then run `npm run test:security-api`. Do not reuse customer/production accounts or point this suite at production. Missing variables cause an explicit blocked error; values are not printed. This suite is prepared but NOT RUN because the migration is unapplied and the required test credentials/foreign-owner fixture are not configured.

The tests use publishable credentials and synthetic accounts only. Service-role keys are not used. Neither database suite is a substitute for reviewing the owner dashboard's signup/redirect settings before applying the migration.

The previous E2E Playwright run did not return a conclusive final summary; it remains INCONCLUSIVE, not PASS. No production deployment occurred. The migration and test results must be reported separately from the earlier Phase 02.3 checks.
