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

## Phase 03.1 migration and acceptance results (2026-12-19)

- **PASS:** remote preflight verified `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`), local link, existing migration history, no conflicting Phase 03 objects, and exactly one pending migration: `202612190001_phase03_clients_inquiries.sql`. The complete SQL, grants, RLS impact, RPC ownership checks, function execution ACLs, trigger search paths, backfill conditions, and additive/transactional behavior were reviewed. SHA-256: `45D069B78B79DB99B58CD9C7AF0403CC7E55A0E57573AF63559B26CE291DF509`.
- **PASS:** migration applied only to the approved project using Supabase CLI `3.7.0` and the remote migration runner. Local/remote history now matches; a second dry run reports no pending migration. Post-apply catalog checks found the expected tables/RLS, foreign keys, AAL2 gates, functions/privileges, triggers/indexes, zero generated-reference mismatches, and unchanged synthetic roles.
- **PASS:** `npm run typecheck`, `npm run lint`, `npm test` (3 files, 10 tests), `npm run build`, and `npm run test:e2e` (1 backend-disabled login/accessibility test). Build completed with route-separated framework and Supabase chunks; no Vite size warning was emitted. Wrangler output was redirected to ignored project-local `.wrangler-state`; generated `.dev.vars` was confirmed ignored and untracked, and only variable names were inspected.
- **PASS:** `npm run test:security-api` (1 file, 1 test) against `archiveflow-dev` with approved synthetic accounts. It covers anonymous/non-admin/AAL1 denial, two independent AAL2 admins, cross-owner row and foreign-key isolation, profile self-promotion denial, trigger-generated audits, audit tampering denial, normalized contacts, duplicate candidates without merge, atomic failed request rollback, automatic timestamps/status history, request conversion and duplicate conversion denial, client archival and permanent-delete denial. One separate attempt timed out during transient remote latency; the complete rerun passed with a latency-appropriate timeout.
- **PASS:** `npm run test:e2e:security` completed against `archiveflow-dev` after granting the test process outbound network access. It verified synthetic administrator sign-in, TOTP challenge/AAL2 workspace authorization, live numeric dashboard client/request counts and recent request rows, client create/edit/archive/restore/search/filter/sort/pagination, primary-contact presentation, multiple contacts and safe communication links, request creation for existing and new clients, duplicate review, status history and conversion, session persistence, logout, protected routes, axe scans on dashboard/client/request list/detail/create forms, and no horizontal overflow at 360/390/768/1024/1440 px. Responsive CSS and dashboard metric contrast were adjusted after automated findings. A test setup correction ensures local storage is cleared only once before login, not on subsequent page navigations. Earlier failed/incomplete runs are not counted as passes.
- **PASS:** the final read-only owner-scoped SQL count check returned 47 non-archived clients, 4 non-final requests, and 0 follow-ups in the next seven days. The dashboard uses these same status/date predicates; authenticated browser checks confirmed live numeric counts and recent request rows.
- **BLOCKED / NOT RUN:** pgTAP (34 assertions) requires the local Supabase/Docker stack. Docker was not installed. Owner MFA state, recovery delivery, production acceptance, and behavioral TRUNCATE assertion remain outstanding.

Remote acceptance created only synthetic records. The read-only inventory after the tests found the following Phase 03 synthetic clients; API/UI tests can leave multiple retained rows after interrupted attempts. Do not delete them through privileged cleanup: use archive/restore only and retain append-only audit/history evidence.

| Client UUID | Reference | Observed status | Notes |
|---|---|---|---|
| `ae5e92bd-3417-47d7-9b41-b323329725f5` | `CL-000009` | active | synthetic API request/conversion fixture |
| `7861e545-6c65-4bcc-88dc-2609ca0e5e66` | `CL-000011` | prospect | synthetic duplicate review/API fixture |
| `d1966dc9-293a-41e2-b3c3-98ef3ae7c4ee` | `CL-000012` | prospect | retained interrupted browser attempt |
| `094ed9b5-f800-4c15-ab31-91debd34ef04` | `CL-000013` | prospect | retained browser attempt |
| `f467b2aa-fe5c-49f7-9d34-013100d98b8a` | `CL-000014` | prospect | retained browser attempt |
| `8671d20a-eca5-457f-9ca2-8e4d2d336321` | `CL-000015` | prospect | retained browser attempt |
| `d7d6bf30-fe62-4606-8260-e0933ead890c` | `CL-000022` | active | synthetic API request/conversion fixture |
| `ce7c762d-944a-4938-93f8-01586e4c6e0c` | `CL-000024` | prospect | synthetic API duplicate review fixture |
| `f55eebd9-b1bc-44f1-8f84-f130079728df` | `CL-000025` | prospect | retained browser attempt; 2 contacts |
| `3c82e297-d1d4-4f1e-ac09-7df8dc715301` | `CL-000026` | active | browser existing-client request conversion; 2 contacts |
| `b3841847-fd47-4b5f-9f21-2970b57ee865` | `CL-000027` | active | browser new-client request conversion |
| `b919ca3d-ff8f-4274-a128-29c8d7618206` | `CL-000028` | active | browser existing-client request conversion; 2 contacts |
| `f34dcffa-328f-4f7f-8dfd-a5b99a74bb1b` | `CL-000029` | active | browser new-client request conversion |
| `60c531da-beb2-4864-bc57-2e99cb5e557b` | `CL-000030` | active | browser existing-client request conversion; 2 contacts |
| `8c59c345-4e79-49c5-ad32-dce9ef28c172` | `CL-000031` | active | browser new-client request conversion |
| `cdf75cf2-fb61-4ee6-a1ad-fd7dbe73900e` | `CL-000032` | active | browser existing-client request conversion; 2 contacts |
| `6da93807-0894-46b8-a31b-fe65eb9460e6` | `CL-000033` | active | browser new-client request conversion |
| `aa0812b6-cb44-4599-ae08-a5cb8d088d16` | `CL-000034` | active | browser existing-client request conversion; 2 contacts |
| `adcea0c0-4776-4d26-84cf-388811710390` | `CL-000035` | active | browser new-client request conversion |
| `254f127b-1e57-467a-a579-a99e0ec0e543` | `CL-000036` | active | browser existing-client request conversion; 2 contacts |
| `48e3f386-76fe-42c1-8316-e3d3a0d734e9` | `CL-000037` | active | browser new-client request conversion |
| `eb1d5d75-c2f9-40bb-b611-faa87e516658` | `CL-000038` | active | browser existing-client request conversion; 2 contacts |
| `bd8c39b8-859e-4a63-b16c-c20cbf64af8d` | `CL-000039` | active | browser new-client request conversion |
| `157ca4ac-b278-4d2b-a21e-1c5aa09ce4de` | `CL-000040` | active | browser existing-client request conversion; 2 contacts |
| `ebc29a8a-749e-46fa-b25e-d20ac83917aa` | `CL-000041` | active | browser new-client request conversion |
| `3813face-3e5b-4bfd-824a-41fb6c7b64e6` | `CL-000042` | active | browser existing-client request conversion; 2 contacts |
| `c6cd698d-4721-47d4-b0bc-e5a75a09747f` | `CL-000043` | active | browser new-client request conversion |
| `7f61bc50-70de-486f-89ac-ea2fbf66d9f8` | `CL-000044` | active | browser existing-client request conversion; 2 contacts |
| `f6d1a2d3-a872-48a6-a0ce-a454395ff4d2` | `CL-000045` | active | browser new-client request conversion |
| `5fa5cb18-cabf-44bc-98ba-f32512ba35ae` | `CL-000046` | active | browser existing-client request conversion; 2 contacts |
| `b001de8f-4017-46e3-9d06-fc4dd09e4de5` | `CL-000047` | active | browser new-client request conversion |
| `cbc2d0fc-de86-4248-831d-cc9b6252f2e5` | `CL-000048` | active | browser existing-client request conversion; 2 contacts |
| `2899b675-e180-4ae1-ba88-4fdfe2dd529f` | `CL-000049` | active | browser new-client request conversion |
| `b6fdd963-0279-4685-8bcc-7c461dac4607` | `CL-000050` | active | browser existing-client request conversion; 2 contacts |
| `b3da4d67-c789-45d6-8ee8-4a58f49f5675` | `CL-000051` | active | retained UI acceptance fixture; 2 contacts |
| `dd28571c-9b6f-453c-bde3-17c562b2696c` | `CL-000052` | active | retained UI acceptance fixture; 2 contacts |
| `5ffb3599-73c0-4f4e-9f33-6c28aa98d657` | `CL-000053` | active | retained UI acceptance fixture; 2 contacts |
| `132a14b0-8f78-4dd8-9261-a06345a260c7` | `CL-000054` | active | retained UI acceptance fixture; 2 contacts |
| `f289ece3-5afb-4c0c-9998-cc9918962558` | `CL-000055` | active | browser new-client request conversion |
| `591bde95-b134-4c5e-b7da-4907935881ff` | `CL-000056` | active | browser existing-client request conversion; 2 contacts |
| `05020b8b-235e-46be-b85d-40d07b5cc3bd` | `CL-000057` | active | browser new-client request conversion |
| `cd528b49-9220-4d8d-b112-f900a31c086d` | `CL-000060` | active | browser existing-client request conversion; 2 contacts |
| `c77d8f41-1a72-49f0-8b9c-a3e3f1039d1b` | `CL-000061` | active | browser new-client request conversion |
| `ee0e009d-a1b3-4d97-87eb-3131ba22c791` | `CL-000062` | active | browser existing-client request conversion; 2 contacts |
| `6c0fe02a-b9c4-4eb4-a30a-a5795843c468` | `CL-000063` | active | browser new-client request conversion |

No emails, phone numbers, passwords, tokens, or MFA seeds are included here. Synthetic account credentials remain only in ignored local configuration. Do not use the personal administrator account for destructive tests.

### Manual acceptance still required

For owner spot-check, run the app from `apps/web` at `http://127.0.0.1:5173` with local project configuration and a synthetic AAL2 admin. Review the retained synthetic records listed above, test a fresh synthetic client/request if desired, confirm the archive/restore and responsive header behavior, and do not use real customer data. Phase 04 is now underway locally; remote migration application and live workspace acceptance remain gated by explicit Phase 04.1 approval.

## Phase 04 local implementation status (2026-12-20)

### Executed local checks

- **PASS:** `npm run typecheck`.
- **PASS:** `npm run lint`.
- **PASS:** `npm test` — 4 files and 12 tests, including Phase 04 case progress calculation.
- **PASS:** `npm run test:e2e` — one backend-disabled login/accessibility test. This does not exercise the new authenticated client workspace.
- **PASS:** `npm run build` completed after removing mixed static/dynamic imports. The final run used workspace-local Wrangler state and emitted no build warnings. A prior default-profile run logged an `EPERM` to the user AppData Wrangler log path; no secret values were printed.

### Prepared but not executed

- `apps/web/supabase/tests/database/202612190002_phase04_workspace.sql` is a 28-assertion pgTAP suite for AAL1/non-admin denial, stage snapshot and fixed workflow, composite service ownership, hierarchical references/cycle rejection, service creation/status history, automatic timeline/audit, timestamps, and client archive/restore status preservation. **BLOCKED / NOT RUN:** Docker and `psql` are not available, and Docker installation is prohibited.
- `apps/web/supabase/tests/api/phase04.api.test.ts` uses only configured synthetic accounts in `archiveflow-dev` and verifies anonymous/non-admin/AAL1 denial, two-admin isolation, cross-owner FK denial, guarded service RPC, status/timeline/audit creation, metadata minimization, tampering denial, archival, and session revocation. **BLOCKED / NOT RUN:** the Phase 04 migration has not been applied; running this test against the current remote schema would produce invalid results and write no valid Phase 04 fixtures.
- No Phase 04 accounts, services, institutions, or client fixtures have been created. The Phase 03 synthetic fixtures remain unchanged.
- No authenticated Playwright, axe, or viewport check against the workspace was run. Current UI-only Playwright covers the backend-disabled login page only. Live workspace visual and accessibility acceptance waits for the migration approval and a fresh test fixture plan.

### Owner manual acceptance after a separately approved migration

1. Confirm the exact target `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`) and approved migration `202612190002_phase04_client_workspace.sql`. Apply only after a reviewed preflight and explicit Phase 04.1 authorization.
2. Run the read-only SQL catalog checks in `DATABASE_DESIGN.md`, then rerun `npm run test:security-api` with the synthetic account variables in ignored `apps/web/.env.test.local`. Never send the values to chat or add them to Git.
3. With a synthetic AAL2 admin, create one clearly synthetic client for each workflow, add multiple contacts, verify duplicate candidates and primary-contact behavior, update profile data, archive and restore, and confirm the `CL-` reference is unchanged.
4. Update stage state and case state; verify history/timeline and that changing the workflow after stages exist is rejected. Add a service from catalog and institution, set person/application/date fields, update status/reference, archive and restore, and verify generated status/audit/timeline rows.
5. Run authenticated Playwright and axe against the approved development project at 360, 390, 768, 1024, and 1440 px. Check no page-level horizontal overflow, direct tab links, keyboard labels/focus, loading/error/empty states, safe contact links, and AAL1/non-admin denial. Do not run destructive tests on the personal owner account.
6. Keep synthetic fixtures unless an approved non-bypass cleanup path exists; append-only audit/history must not be deleted.

Phase 04 implementation is not production readiness. Owner MFA/recovery, pgTAP, production security acceptance, and future files/finance/family-tree modules remain outstanding.

## Phase 04.1 migration and acceptance results (2026-12-20)

- **PASS:** The owner-approved target was rechecked as `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`). CLI `3.7.0` reported local/remote history through `202612190001_phase03_clients_inquiries.sql`, exactly one pending approved migration `202612190002_phase04_client_workspace.sql`, and a dry run listing only that migration. Its approved SHA-256 matched: `BEC5996AA0210865F6A46FAF0FBDEE3C98425CF2888CA45E0B0B31E7D747BAEF`.
- **PASS:** The Phase 04 migration applied successfully to the explicitly referenced development project. The post-apply migration list recorded it. At that point the dry run had no pending migration. The CLI labels the project environment `production`; the owner confirmed this project reference is the development target.
- **PASS:** Read-only catalog verification found all eight expected tables with RLS enabled, owner-scoped and restrictive AAL2 policies, no anonymous table access, no authenticated DELETE/TRUNCATE grants, and read-only grants on generated history/timeline tables. Trigger functions are enabled; helper functions use an empty search path and direct API execution is revoked. RPCs preserve the `postgres` owner and authenticated-only execution. Profile roles remained 3 admins and 1 non-admin.
- **PASS:** Immediately before API testing, Phase 02/03 counts matched the preflight: 54 clients, 76 contacts, 44 leads, 111 lead-history records, and 364 audit events. No existing client reference was rewritten. Counts later increased through approved synthetic API tests; current aggregate counts are 58 clients, 79 contacts, 46 leads, 116 lead-history records, and 404 audit events.
- **FAIL:** The live Phase 04 API suite confirmed a client restore defect. Restoring an archived client re-runs stage initialization and PostgreSQL rejects duplicate `(client_id, workflow_key, stage_key)` snapshots. The test-created synthetic fixture is retained: client `CL-000066` (`c2a80129-2bd9-4958-abca-afb70aeff546`) is archived with five preserved stages; service `6e3544db-b165-4905-a27e-8329db1c40c9` (`1.0`) is submitted and active. No cleanup bypass or deletion was attempted.
- **PASS:** The existing Phase 02/03 API security suite passed by itself with approved synthetic accounts. Its first combined run had an MFA session setup error while both suites used the same accounts concurrently. The API Vitest configuration now disables file-level parallelism. The combined runner has not been rerun because the Phase 04 restore defect remains.
- **BLOCKED / NOT RUN:** The initial sandboxed API run could not reach Supabase; the approved network-enabled run reached the API and exposed the restore defect. pgTAP remains blocked by missing Docker/`psql`. Authenticated Playwright, axe, and authenticated responsive checks have not run; workspace acceptance is incomplete.
- **LOCAL FOLLOW-UP PREPARED, NOT APPLIED:** `apps/web/supabase/migrations/202612200001_phase04_restore_idempotency.sql` preserves existing stage snapshots during restore by making the initializer idempotent. This second remote migration is outside the owner's explicit approval for `202612190002_phase04_client_workspace.sql`; request separate approval before applying it.

Phase 04.1 acceptance is **PARTIAL and blocked on approval of the corrective migration**. Do not begin Phase 05. Retain the listed fixture and append-only audit/history records.
## Phase 04.1 acceptance update (2026-12-20)

- The owner-approved workspace migration `202612190002_phase04_client_workspace.sql` and archive-restore correction `202612200001_phase04_restore_idempotency.sql` are applied only to `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`). Migration history and dry-run were verified after the correction; the remote database was up to date at that checkpoint.
- The synthetic authenticated API suite passed after the restore and service-reference corrections. It covered administrator AAL2 access, anonymous/non-admin/AAL1 denial, two-administrator isolation, ownership/FK rejection, case stage snapshots and transitions, service status/history, exact hierarchical references, audit protections, and client archive/restore. API files are run sequentially because they share synthetic MFA accounts.
- Authenticated Playwright passed against the development project, including TOTP, session reload/logout/protected-route behavior, client/service/directory/request workflows, axe checks, keyboard checks, and 360/390/768/1024/1440 px viewports. A later rerun after the viewport and keyboard additions passed (1 test, 54.3 seconds).
- Local checks in the current working tree: typecheck, lint, unit tests (4 files/12 tests), production build, and backend-disabled Playwright (1 test) completed successfully. The production build exited 0 and produced client/worker bundles, but Wrangler logged an `EPERM` while trying to write under the user AppData profile. A prior run used workspace-local Wrangler state successfully; no application build failure was reported here.
- Acceptance found and fixed a reference-format mismatch: the previous deployed RPC returned `3.0.1` where `3.1` was required. Owner-approved migration `202612200002_phase04_service_reference_format.sql` now produces `3.1`, `3.2` under `3.0`; the updated API assertion and full suite pass.
- pgTAP remains **BLOCKED / NOT RUN** because Docker/psql are unavailable and Docker installation is prohibited. Owner-specific MFA/recovery acceptance and production security acceptance remain outstanding. No Phase 05 work has started.

### Final Phase 04.1 verification after service-reference migration (2026-12-20)

- **PASS:** Preflight verified the approved target, migration SHA-256, sole pending status, and dry-run list. `202612200002_phase04_service_reference_format.sql` applied successfully to `archiveflow-dev` only. Local and remote migration histories match; post-apply dry run reports up to date.
- **PASS:** Read-only catalog verification found all eight Phase 04 tables with RLS and two policies each, zero anonymous grants, zero authenticated DELETE/TRUNCATE grants, and unchanged profile role counts (3 administrators, 1 non-administrator). The service RPC remains `SECURITY INVOKER`, `postgres`-owned, fixed empty search path, and authenticated-only execute; trigger helpers remain non-callable directly.
- **PASS:** Full synthetic Phase 02/03/04 API suite: 2 files, 2 tests. This includes anonymous/non-admin/AAL1 denial, AAL2 access, cross-admin isolation, ownership and FK checks, exact `N.0`/`N.1` reference behavior, history/audit protection, and archive/restore.
- **PASS:** Authenticated Playwright: 1 test (53.9 seconds), covering synthetic TOTP, AAL2 session persistence, logout, protected routes, client/service/directory/request flows, axe, keyboard interaction, and 360/390/768/1024/1440 px viewports.
- **PASS:** Typecheck, lint, unit tests (4 files/12 tests), backend-disabled Playwright (1 test), and production build. Build exited 0 and emitted bundles; Wrangler logged a non-fatal AppData log-write `EPERM` warning.
- **BLOCKED / NOT RUN:** pgTAP due unavailable/prohibited Docker. **OUTSTANDING:** owner-specific MFA and recovery verification, production security acceptance. No sanitized screenshots were captured. No Phase 05 work has started.
# Phase 05 local finance implementation status (2026-12-20)

The Phase 05 migration `202612200003_phase05_financial_management.sql` is local only and was not applied remotely. SHA-256: `F93C71BB78D83AF14FD4BF1E3B14458CC442C3C0D1AC12D1DBC0D59643AE0AE9`. `apps/web/supabase/tests/api/phase05.api.test.ts` prepares synthetic API checks for anonymous/non-admin/AAL1 denial, two-admin isolation, AAL2 operations, service fee conditions, expense reimbursement, payment allocation limits and concurrency, refunds, financial corrections, explicit conversion rounding, cross-client denial, and audit/history protection. It cannot pass until a separately approved migration is applied and dedicated synthetic fixture variables are configured. Do not include passwords, TOTP secrets, API keys, session tokens, or customer details in test output.

`apps/web/supabase/tests/database/202612200003_phase05_financial_management.sql` is a prepared pgTAP suite. It checks RLS/grants, AAL1/non-admin denial, AAL2 payment recording, cross-owner denial, generated financial history and audit, and tamper prevention. pgTAP is BLOCKED while Docker remains unavailable and prohibited.

`apps/web/e2e/finance.auth.spec.ts` and `playwright.finance.config.ts` provide the synthetic administrator TOTP/accessibility/responsive browser run. It requires an approved schema and a clearly synthetic `SUPABASE_TEST_FINANCE_CLIENT_ID`; the final execution result is recorded in the Phase 05.1 final execution update below.

Automated unit tests cover exact minor-unit arithmetic, half-up FX conversion, currency separation, summary reconciliation, and CSV formula safety. Migration-dependent browser checks and 360/390/768/1024/1440 finance-page viewport acceptance remain NOT RUN until remote migration approval and synthetic fixture setup. Owner-specific MFA/recovery and production security acceptance remain outstanding.

Executed locally for this checkpoint: TypeScript typecheck PASS; ESLint PASS; Vitest PASS (5 files, 18 tests); production build PASS (Wrangler state redirected to ignored project-local `.wrangler-state/xdg`, no EPERM warning or bundle-size warning); backend-disabled Playwright PASS (1 login/accessibility test). These checks do not execute the new database migration or finance API/browser suites.

## Scenario matrix and expected accounting behavior

| Scenario | Expected result |
|---|---|
| Free preliminary research | Zero agreed fee; no receivable |
| Fixed service fee | One current service obligation in its original currency |
| Success-conditioned fee | Future until explicit successful outcome; workflow completion alone leaves it future |
| Partial result | Remains future until owner records the agreed amount with a reasoned adjustment and separately marks due |
| No document, official negative response, cancelled/discontinued service | Unallocated success-conditioned fee is cancelled; no automatic charge |
| Owner-advanced government fee | Actual expense plus one reimbursable obligation when configured |
| Client-paid government fee | Actual expense shown separately; no second charge |
| Fee included in fixed service price | Actual expense remains visible; no separate reimbursement obligation |
| Additional reimbursable/non-reimbursable expense | Reimbursement obligation only when eligible and explicitly required |
| Advance, partial, multiple, multi-service receipts | One receipt record; separate allocations cannot exceed unrefunded receipt value |
| Unallocated credit/overpayment | Net receipts less allocations, grouped by currency |
| Refund | Immutable refund references a receipt; allocated funds must first be released |
| Multiple currencies / explicit conversion | Separate totals; saved-rate conversion snapshot only, no silent ledger rewrite |
| Precision and rounding | Exact two-decimal minor units; explicit conversion half-up to two places |
| Duplicate/concurrent/cross-client allocation | Unique payment-obligation pair, locked rows, and owner/client checks prevent duplication and over-allocation |
| Cancellation/reopening and record retention | Reasoned status events; no permanent financial deletion; service cancellation creates no automatic fee |
| Statement/CSV/dashboard | Excludes internal notes, formula-safes CSV, groups totals by currency, reconciles to ledger rows |

The proposal `apps/web/supabase/proposed_migrations/202612200004_phase05_service_outcomes.sql.proposed` and expanded synthetic API assertions distinguish status from result, test pending/successful/no-document flows and AAL1 denial, and add a concurrent refund race. They are prepared locally and require a separate approval after review. Live verification remains gated on migrations, remote history/dry-run, synthetic fixture setup, and authorization.

## Phase 05.1 execution checkpoint (2026-12-20)

- **SUPERSEDED:** The approved migration checksum `F93C71BB78D83AF14FD4BF1E3B14458CC442C3C0D1AC12D1DBC0D59643AE0AE9` matched at preflight. The authenticated push then failed on a PostgreSQL syntax error in the conversion RPC. Read-only follow-up confirmed migration 003 remains pending and zero Phase 05 financial tables/functions were created. The local fix parenthesizes the CASE expression; corrected candidate SHA-256 is `5B88FFC389F8EC6F0CD2A7C6A6215B5203077770FFF742C02F87D168D796D179`. It requires fresh owner approval before retry.
- **PASS:** TypeScript typecheck, ESLint, Vitest (5 files / 18 tests), production build, backend-disabled Playwright (1 test), and synthetic Phase 02/04 authenticated API regression (2 files / 2 tests). The authenticated API regression used the archiveflow-dev-only test configuration.
- **BLOCKED / NOT RUN:** Phase 05 financial API suite, finance authenticated Playwright/accessibility/responsive checks, live catalog verification, and migration application because the migration is not applied. pgTAP remains blocked by Docker being unavailable/prohibited. No finance screenshot was captured.
- **Local correction:** Service outcome is separate from workflow completion. Partial outcomes record the agreed amount and a reasoned adjustment; completed status leaves success-conditioned fees future. The additive migration proposal SHA-256 is `48A489B3BFCCB7D0B5664A39EFB5913345536CE824340F92EA04A72E6A33FAC3`; it is outside CLI migration discovery and requires separate approval.
- **Security boundary:** No personal account was modified. Tests used the existing synthetic allowlists. Live financial behavior is not claimed as accepted until migration sequencing and authenticated acceptance complete.

## Phase 05.1 final execution update (2026-12-20)

- **PASS:** Owner-approved `202612200003_phase05_financial_management.sql` was applied to `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`) after the first attempt failed transactionally on a CASE expression. The failure left 003 pending and created no financial objects. The corrected migration checksum was `5B88FFC389F8EC6F0CD2A7C6A6215B5203077770FFF742C02F87D168D796D179`; after owner approval, 003 applied and was verified before 004.
- **PASS:** `202612200004_phase05_service_outcomes.sql` SHA-256 `48A489B3BFCCB7D0B5664A39EFB5913345536CE824340F92EA04A72E6A33FAC3` was then applied. CLI local/remote history records both migrations and the final dry run reported up to date. Target reference was rechecked before each push.
- **PASS:** Post-migration catalog checks found ten financial tables, all with RLS and owner/AAL2 policy pairs; no anon table reads and no direct authenticated insert/update/delete/truncate grants. Business RPCs remained postgres-owned with fixed empty search paths and authenticated execution; trigger helpers were not API-executable. Outcome history was append-only. Existing administrator role counts remained 3 admins / 1 non-admin. No legacy service outcomes were inferred; 29 existing service items remained pending.
- **PASS:** Authenticated API security suites passed after correcting the test to normalize PostgREST numeric JSON values before exact amount comparison. The Phase 05 suite covers synthetic admin AAL2 authorization, anonymous/non-admin/AAL1 denial, two-admin isolation, cross-client denial, outcome transitions, service fee conditions, expense reimbursement, payment allocation/concurrency, refunds/concurrency, conversion/correction paths, and audit/history protections. API suite result: 3 files / 3 tests.
- **PASS:** Finance authenticated Playwright completed synthetic TOTP sign-in, finance tab access, CSV download and internal-note exclusion, outcome control availability, refund confirmation display without submitting the refund, axe checks, responsive checks at 360/390/768/1024/1440 px, dashboard month input, and logout (1 test passed). The existing authenticated workspace regression also passed (1 test) after its Finance placeholder assertion was updated. Mobile overflow and scrollable-region accessibility findings were fixed. Financial numeric fields are read from PostgREST as text to preserve exact decimals.
- **PARTIAL:** Browser acceptance verifies display, navigation and safe confirmation, while financial write workflows are exercised by API tests rather than every UI dialog path. The test intentionally dismisses the refund confirmation and does not create a refund through the browser. No browser payment/expense mutation acceptance is claimed.
- **PARTIAL:** `client_paid` and `included_in_price` expense branches, all supported currency boundaries, and allocation-release-before-refund workflows do not each have an independent live API/browser scenario. Refunds require explicit prior allocation release; the flow never releases allocations silently. pgTAP remains **BLOCKED / NOT RUN** because Docker is unavailable and installation is prohibited.
- Synthetic fixtures and append-only audit/history entries created by approved tests are retained; no cleanup bypass was used. Test credentials remain in ignored local `.env.test.local` and are not included in reports or Git. Owner-specific MFA/recovery checks and production security acceptance remain outstanding. At the Phase 05.1 checkpoint, Phase 06 had not started; the later Phase 06 checkpoint is recorded below.

## Phase 06 private document checkpoint (2026-12-20)

- Implemented locally: client Files tab, private document metadata/storage API, file signature/type/extension/25 MiB validation, SHA-256, one-minute signed download, audit intent, and archive-only action. Migration `202612200005_phase06_private_documents.sql` SHA-256 `F29EF0BDFE8B53826B51050421E49EBBD5DE12D68FD43D938A835D0CAECC0307` is not applied remotely.
- **PASS:** TypeScript typecheck, ESLint, Vitest (6 files / 21 tests), production build, existing Phase 02/04/05 API/security regression (3 files / 3 tests), backend-disabled Playwright (1 test), and Phase 05 finance authenticated Playwright regression (1 test).
- Added unit tests for valid and mismatched PDF/JPEG/PNG signatures, size/name/type rejection, and SHA-256. The Phase 06 unit tests passed in Vitest.
- Prepared `phase06.documents.api.test.ts` for anonymous, non-admin, AAL1, AAL2, cross-admin isolation, direct mutation denial, private upload/download, archive, audit redaction, and permanent-delete denial. It is **NOT RUN** because the remote schema/bucket migration remains unapplied. pgTAP remains **BLOCKED** because Docker is unavailable/prohibited. A dedicated documents Playwright test is also prepared and **NOT RUN** pending migration application.
- RLS/AAL2, storage access, file lifecycle, download audit, and archive behavior are source reviewed only. Remote catalog/dry-run, local pgTAP, documents API, documents authenticated Playwright, and document accessibility/responsive acceptance are **NOT RUN**. Do not treat the Phase 06 feature as accepted until these checks pass after approved development migration application.
- Do not upload real sensitive documents: direct Storage API clients can bypass browser byte-signature checks and there is no malware scanner/server-side content inspection. Existing signed links can remain valid for up to 60 seconds after archive. Storage retention, backup/restore, incident handling, and production legal/privacy review remain outstanding.

### Production readiness checklist carried forward

- **BLOCKED:** pgTAP / local database security suite (Docker unavailable and prohibited).
- **OUTSTANDING:** owner-specific AAL2 MFA and password-recovery delivery verification.
- **OUTSTANDING:** Phase 05.1 browser write-path coverage, `client_paid` and `included_in_price` expense scenarios, and all supported currency-boundary cases.
- **OUTSTANDING:** independent encrypted database/object backups, retention policy, and isolated restore drill.
- **OUTSTANDING:** server-side file signature/content inspection, malware scanning, upload abuse controls, deletion/retention process, and production storage-policy review.
- **OUTSTANDING:** production security assessment, legal/privacy basis and notice, incident response, processor/region review, and documented RPO/RTO.

## Phase 06.1 database/storage preflight (2026-12-20)

- **PASS:** Baseline `03f61dd` is HEAD, working tree was clean before this report, and the local Phase 06 migration SHA-256 matched the expected `F29EF0BDFE8B53826B51050421E49EBBD5DE12D68FD43D938A835D0CAECC0307`.
- **PASS:** Supabase CLI 3.7.0 history on `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`; CLI label `production` is the owner-confirmed environment label) records local and remote migrations 001 through 004 as applied. Exactly 005 is pending. `db push --dry-run --remote=eoqmuzqqjwxdnhyewaba --skip-vault` listed only `202612200005_phase06_private_documents.sql`; no apply was run.
- **PASS:** Read-only catalog inventory found 25 existing public tables, all with RLS enabled. No `client_documents` relation, proposed document RPC, private bucket ID, or proposed policy-name conflict exists. Remote Storage currently has zero buckets, zero objects, zero `storage.objects` policies, and zero `storage.buckets` policies; RLS is enabled on both Storage tables.
- **PASS WITH POLICY NOTE:** anon/authenticated have underlying INSERT/SELECT/UPDATE/DELETE grants on `storage.objects` and `storage.buckets`, but RLS is enabled and no policy currently authorizes these operations. `service_role` is privileged as expected. The proposed migration adds only bucket-scoped object INSERT and SELECT policies; it adds no object UPDATE/DELETE policy and no bucket-table policy. The Storage API does not require a policy on `storage.buckets` for file operations.
- **PASS:** Existing `clients` and `audit_events` policies include administrator/owner scope and restrictive AAL2. Authenticated has no `audit_events` INSERT/UPDATE/DELETE; anon has no table rights. `public.is_admin()` remains postgres-owned SECURITY DEFINER with empty `search_path`, executable by authenticated only. No proposed document function conflicts exist.
- **FAIL / MEDIUM:** The proposed `finalize_client_document` only checks that an object path exists. It does not compare `storage.objects.metadata.size` or `.mimetype` to the reserved `client_documents.byte_size` and `content_type`. A direct API client can reserve one size/type, upload another allowed size/type at the exact path, and finalize inconsistent metadata. This is an integrity issue, not a cross-owner disclosure.
- **PARTIAL / MEDIUM:** A process interruption after reservation or upload can leave a row in `uploading` and possibly a private object consuming quota. No retry/finalize reconciliation or controlled orphan cleanup flow exists. Such rows/objects are not downloadable under the current proposed status policies, but can consume the Free storage allowance.
- **HIGH BEFORE REAL-DATA USE:** Browser signature checks can be bypassed by a direct API client; Storage allowed MIME types validate declared metadata, not file bytes or malware. Do not use real sensitive documents until server-side validation/scanning and operational response are addressed.
- **PASS:** Archive blocks new signing/reads through proposed policies. A signed URL already issued for 60 seconds is not individually revocable; private Storage signed URLs bypass RLS until their expiry. Do not describe archive as immediate revocation.
- **NO-GO:** Do not apply the checksum-matching migration as-is. Correct and review the metadata size/MIME consistency check and an idempotent recovery strategy for interrupted uploads, produce a new checksum, repeat dry-run and security review, then request explicit approval. No remote mutation occurred.

## Phase 06.2 local security remediation (2026-12-20)

- Added exact actual Storage metadata checks in the server-only finalizer and Edge Function, including guarded size parsing, MIME equality, bucket/path/owner/client/state checks, and row locking. Authenticated users cannot execute finalization directly. Same-checksum finalization is idempotent.
- Added owner-scoped request UUID idempotency, same-reservation retry, stale upload transition after 24 hours, and API-only deletion of failed/incomplete objects after a one-hour grace period. Cleanup is audited; accepted/archived files remain non-deletable. A long-running upload racing stale cleanup still needs a live concurrency test.
- Added `validate-client-document` Edge Function. It validates a Supabase JWT, AAL2 and current admin profile, retrieves only the user-owned object with the service role, checks Storage metadata and actual signature, enforces 25 MiB, computes SHA-256, and invokes the service-only finalizer. It buffers files in memory. No malware scanner or external file transfer is used.
- Corrected migration SHA-256: `A0E91A5FB416F1D5F2A2DCB5A64C625D36D1660994BAF3E5B01A106D87E19AB3`.
- **PASS:** typecheck, ESLint, Vitest (6 files / 23 tests), production build, and UI-only Playwright (1 test). Build completed with the existing Wrangler log-path `EPERM` warning. Unit tests cover valid/invalid file signatures, empty/truncated content, size/MIME metadata mismatch, malformed/missing metadata, and SHA-256.
- **NOT RUN:** authenticated document API and document Playwright suites because the remote migration is unapplied and Edge Function undeployed. pgTAP remains **BLOCKED** because Docker is unavailable/prohibited. Edge Function runtime execution and maximum-size CPU/memory measurements are **NOT RUN**.
- **BLOCKED in the agent environment:** repeat remote schema/Storage inventory, migration history, and dry-run. The linked project ref locally is `eoqmuzqqjwxdnhyewaba`, but the Supabase CLI returned `AccessTokenRequiredError`; no access token was requested or printed. Owner-verified history/dry-run evidence was provided later below; fresh schema/Storage inventory is still not claimed.
- Do not apply or deploy this revision yet. Validate the Edge Function in a supported local database/function runtime, include the cleanup/upload race, complete read-only remote preflight, then seek explicit development application approval. Malware scanning, incident/retention procedures, and signed URL expiry after archive remain production blockers.

### Phase 06.2 acceptance matrix

- Local PASS: malformed/absent/mismatched Storage metadata and invalid byte signatures; SHA-256; configured size boundary validation; frontend upload invocation compiles.
- Prepared, NOT RUN: unauthenticated/non-admin/AAL1 denial; AAL2 admin success; owner/client/path binding; direct finalizer denial; MIME/size mismatch denial; missing object and invalid state; duplicate reservation; concurrent idempotent finalization; interrupted upload retry; cross-owner stale cleanup denial; stale cleanup only for failed incomplete objects; archive retention; audit redaction and integrity; signed URL and UI accessibility/responsive checks.

## Phase 06 owner-verified migration evidence and local scope (2026-12-20)

The owner reports from local PowerShell that Supabase CLI authentication works for `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`), migrations 001–004 are present locally and remotely, Phase 05 migrations 003/004 are applied, and the dry run lists exactly one pending migration: `202612200005_phase06_private_documents.sql`. No remote change occurred during that check. This is **OWNER-VERIFIED migration-history/dry-run evidence**, not a fresh functional, API, storage-policy, or security test by this agent. The listed 005 SHA-256 is `A0E91A5FB416F1D5F2A2DCB5A64C625D36D1660994BAF3E5B01A106D87E19AB3`. Migration 005 remains unapplied pending explicit approval.

### Local feature inventory

- **Implemented in local source:** client document metadata association; upload and same-reservation retry; archive; one-minute signed download; PDF/JPEG/PNG validation; 25 MiB cap; server-function source for signature, Storage metadata, size, and SHA-256 validation; owner/AAL2 SQL and Storage policies proposed in migration 005.
- **Not implemented:** inline preview, print action, client photo/avatar management, and direct file-to-service association. The current database row associates a file to a client only. These must be scoped and delivered before they can be accepted as Phase 06 functionality.
- **Free-tier planning:** Supabase currently lists 1 GB of Free file storage and a 50 MB maximum global file size; this feature's per-bucket limit is 25 MiB. Archived accepted files remain stored, and upload cleanup covers only incomplete objects, so retention and capacity monitoring are required. Confirm current plan limits before rollout. [Storage pricing](https://supabase.com/docs/guides/storage/pricing) · [upload limits](https://supabase.com/docs/guides/storage/uploads/file-limits)
- **Not remotely live-verified:** proposed table, bucket, policies, finalizer, and Edge Function, because 005 is unapplied/undeployed. No authenticated document API or document Playwright run is claimed.

### CLI authentication discrepancy

In the agent execution environment, CLI 3.7.0 reported `AccessTokenRequiredError`. A non-content check found no `SUPABASE_ACCESS_TOKEN` process variable and no fallback access-token file at the configured `SUPABASE_HOME`; credential contents/keyring were not read. The owner’s separate local PowerShell reports successful login. Supabase documents that CLI login uses native OS credential storage when available and falls back to `<SUPABASE_HOME>\\access-token` otherwise. The evidence is consistent with the owner PowerShell and agent process not sharing the same native credential store or runtime profile; the exact keyring boundary cannot be determined without accessing credentials, which was not done. No token was requested, copied, or created.

### Phase 06.1 acceptance plan

1. Before any apply: verify project reference and migration checksum; perform read-only schema, Storage bucket/policy, grant/RPC inventory; confirm no conflicts; record dry run showing only 005 pending.
2. After explicit apply approval: verify migration history, table/FK/index/RLS/trigger/function/grant catalog and private bucket restrictions; verify no prior data or administrator role changed.
3. Synthetic authenticated API tests: anonymous/non-admin/AAL1 denial; AAL2 owner access; cross-owner/client/path denial; direct finalizer denial; actual MIME/size/signature mismatch; duplicate and concurrent finalization; retry after upload interruption; stale cleanup and audit; accepted/archive deletion denial; audit redaction/integrity.
4. Authenticated Playwright: upload, pending/error/retry, archive, signed download, accessibility, keyboard flow, and viewports 360/390/768/1024/1440. Preview/print, photo, and service association are excluded until implemented.
5. pgTAP remains blocked without Docker. Measure Edge Function runtime at the 25 MiB limit and exercise upload/cleanup concurrency before treating server validation as accepted. Keep malware scanning and production readiness outstanding.

## Phase 06 complete local UI implementation (2026-12-20)

This section supersedes the earlier Phase 06 local feature inventory above. The client Files tab now supports multi-file selection and drag/drop, sequential uploads with per-file progress, same-reservation retry, metadata editing, built-in/custom categories, search/filter/sort, archive/restore, private preview/download/print, client photo association, and document links to service, expense, and payment records. Metadata relations use owner/client composite foreign keys and guarded AAL2 RPCs in the local migration. The migration remains unapplied and the validator Edge Function remains undeployed.

The capacity indicator totals known document rows for the current client (including archived rows) against a configured 1 GiB budget. It is an application estimate, not a measurement of project-wide Supabase Storage usage; rows with incomplete uploads and other buckets may differ. The displayed warning thresholds are 70%, 85%, and 95%. Archived accepted objects are retained and consume capacity.

PDF preview uses the browser's built-in PDF viewer in a temporary Blob URL; image preview offers zoom, rotation, fullscreen and print. The app does not use an external viewer/CDN. Browser-native PDF viewers supply their own viewer behavior and controls; confirm behavior in target browsers. [MDN embedding guidance](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content/General_embedding_technologies). Blob URLs are revoked when the viewer closes or changes files. These controls do not sanitize PDF active content or scan for malware. No confidential document testing is authorized.

The migration is now SHA-256 `656F5FC7DC60801265B47BFBB1A0BDAA980C5C5BEF22319396B3135FB73038BF`. It is a local candidate only. Earlier owner-confirmed remote migration history/dry run remains historical evidence that 005 was the one pending migration before these local edits; the changed migration checksum requires a new read-only preflight. No remote database or Storage operation was performed for this implementation.

**Not implemented / partial:** immutable version history and replacement flows; document listing directly within service and finance detail panels (links can be managed from the Files tab); actual project-wide Storage usage; a bundled PDF parsing/sanitization library; malware detection; production backup, retention and incident response. Keep these explicit before Phase 06.1.

At last check, local unit tests passed (6 files / 23 tests), typecheck passed, and the production build passed with a Wrangler log-file `EPERM` warning. Lint and UI-only Playwright are being rerun after the last React effect fixes. Authenticated documents API tests and document Playwright cannot establish live acceptance while migration 005 and the Edge Function remain unapplied/undeployed. pgTAP remains blocked by unavailable/prohibited Docker.

## Phase 06 complete local implementation — final run record (2026-12-20)

- **PASS:** `npm run typecheck`, `npm run lint`, `npm test` (6 files, 23 tests), `npm run test:e2e` (1 backend-disabled login/protected-route test with axe and one 390 px viewport check), `npm run build`, and `git diff --check`.
- **PASS with warning:** production build completed; Wrangler could not write its user-profile log file (`EPERM`) but generated the worker and client bundles. No code/test failure was reported.
- **NOT RUN:** live document API and authenticated document Playwright/accessibility/responsive suite. Migration 005 is unapplied and its validator function is undeployed. The passing UI-only Playwright test covers the login shell only, not document pages.
- **BLOCKED:** pgTAP requires the local Supabase stack/Docker, which is unavailable and prohibited by project instructions.
- **NOT RUN:** a repeat remote schema/Storage inventory and dry-run for the changed migration. Owner-provided earlier history/dry-run evidence applies only to the prior checksum and does not verify this edited migration. The agent CLI profile currently has no usable authenticated CLI credential; no token was accessed or created.
- **No remote mutation:** migration 005 was not applied and the Edge Function was not deployed. Current local migration SHA-256: `656F5FC7DC60801265B47BFBB1A0BDAA980C5C5BEF22319396B3135FB73038BF`.

## Phase 06.1 live development checkpoint (2026-12-20)

The owner approved migration 005 with the checksum recorded above. It was applied to `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`) after target/history/dry-run and catalog preflight. Remote history now shows migrations 001–005 applied and the dry run is up to date. Read-only catalog checks confirmed the four document tables with RLS, private bucket, expected storage/document policies, ownership foreign keys, fixed-search-path SECURITY DEFINER routines, and intended execution grants. These checks establish schema presence and privilege configuration, not full runtime acceptance.

The validator function was deployed with JWT verification enabled. A live synthetic upload suite exposed a critical failure: the reservation RPC computed a path using a generated UUID but did not insert that UUID into the row, allowing the table default to assign a different ID. The Edge Function correctly rejected the mismatch. No accepted document was finalized. This is a **FAIL/blocker** for upload and document acceptance. Migration 005 must remain unchanged; local corrective migration `202612200006_phase06_document_path_integrity.sql` explicitly inserts the ID and quarantines mismatched incomplete reservations as failed without deleting rows or objects. Its current SHA-256 is recorded in the final report. It has not been applied and requires separate owner approval.

Phase 02, 04 and 05 API regression files passed before the Phase 06 suite reached the path mismatch. The Phase 06 suite did not pass. The anonymous Storage test was corrected to accept explicit denial or an empty RLS-filtered list. Synthetic incomplete reservations and objects were created during failed runs; no accepted file and no personal administrator account was involved. A later count-only inventory reported 15 uploading rows and 10 private-bucket objects. No cleanup was performed.

Local UI now includes attachment panels on service, expense and payment detail rows, plus an owner-wide metadata-based storage estimate. Estimates include archived and incomplete document rows but cannot account for orphan objects or provider-level usage. Image validation bounds PNG/JPEG dimensions (12,000 per edge and 20 million pixels) on client and Edge Function paths. This is resource guarding, not malware scanning.

**Local checks:** Vitest 6 files / 24 tests, typecheck, ESLint and production build passed. UI-only Playwright on the changed surfaces and authenticated document Playwright were not run to completion. Runtime benchmarks at maximum size and requested five-viewport screenshots/axe checks remain **NOT RUN**. pgTAP is **BLOCKED** because Docker is unavailable and prohibited. At the time of this first run, the deployed function predated the image-dimension guard; version 2 was later deployed and verified with JWT verification enabled. No production readiness is claimed.

### Phase 06.1 final run addendum

- **Migration 005:** applied to the exact development reference with the owner's approval; migrations 001–005 are applied and remote dry-run is up to date. This is migration history evidence only for functional purposes.
- **Function:** `validate-client-document` is ACTIVE at version 2 with JWT verification enabled on `archiveflow-dev`. Version 2 contains the current caller-RLS reads and image-dimension guard. This does not repair the reservation path defect in migration 005.
- **Count-only artifact inventory:** 15 document rows in `uploading` state and 10 objects in the private bucket. All are synthetic test artifacts from failed/incomplete upload runs. IDs and paths were not output. No cleanup has been run. After migration 006 is separately approved/applied, reconcile only through the existing audited cleanup RPC and supported Storage API; never delete accepted documents.
- **Current 006 SHA-256:** `E7946713EB4B1F09B8E0661E0D3AC652F01530941EACD92CF478C7CC55D92A57`.
- **Unit/type/lint/build/UI smoke:** PASS (6 files / 24 tests; typecheck; ESLint; production build; one backend-disabled login accessibility smoke). Build log output was redirected to ignored workspace config and completed without the prior profile EPERM.
- **Live document lifecycle:** FAIL at reservation path validation; no complete document finalization/download/archive lifecycle accepted.
- **Responsive/accessibility matrix:** NOT RUN for authenticated document and service/expense/payment attachment flows at 360/390/768/1024/1440 px. The passing login smoke is not evidence for these surfaces.
- **Maximum-file runtime/CPU/memory, concurrent upload-vs-cleanup, PDF active-content behavior, malware detection, provider-level quota reconciliation:** NOT RUN or not provided. Malware detection is not implemented.
- **pgTAP:** BLOCKED (Docker is unavailable and prohibited). **Production acceptance:** NOT APPROVED.

## Phase 06.1 approval preflight update (2026-12-20)

The owner approved checksum `E7946713EB4B1F09B8E0661E0D3AC652F01530941EACD92CF478C7CC55D92A57`, but a second full SQL review found that the retry branch could reactivate one of the old mismatched reservations before checking its `storage_path`. The local migration now checks the path on every existing reservation before returning or changing status. Its checksum therefore changed to `3E3F506F7E7E6416A38733C8B1B92392EBF9147376BA6B992B316DD61ED4213D`; the previous approval does not cover this file.

A fresh migration list confirmed 005 applied and 006 sole pending on the exact target. The fresh CLI dry run could not connect because `cli_login_postgres` authentication failed with PostgreSQL SQLSTATE 28P01. The current agent process has no `SUPABASE_DB_PASSWORD`. No migration was applied. CLI documentation identifies `--password` as the remote database password input; credentials were not requested or exposed. Database apply and all migration-dependent acceptance remain blocked until a successful dry run is available with the corrected checksum.

### Phase 06.1 post-migration acceptance update (2026-12-21)

Owner-confirmed migration 202612200006_phase06_document_path_integrity.sql is applied to archiveflow-dev (eoqmuzqqjwxdnhyewaba). The local/remote histories match through 006 and the owner's final dry run reported the remote database up to date. This is migration-history evidence, not fresh functional acceptance. A read-only catalog/API review found four document tables with RLS, a private 25 MiB bucket, AAL2/admin predicates on all three Storage policies, no direct authenticated document writes, reserve RPC execute for authenticated only, finalizer execute for service role only, and append-only audit privileges. Inventory: 24 synthetic document rows (15 failed legacy path mismatches, 9 uploading consistent reservations, zero available/archived), 16 Storage objects totaling 400 bytes, no object-owner mismatch or object without a row; three uploading reservations have no object. No objects or rows were deleted.

The full synthetic API regression exposed a validator defect: Supabase Storage info() supplies size and contentType, while the validator expected size and mimetype. Local code now normalizes the SDK shape and has unit coverage. Before deployment, the remote validate-client-document function remains version 2 and positive validation/finalization is blocked; no function deployment occurred. A targeted test passed that mismatched legacy reservations remain failed and inaccessible, including attempts through Storage download.

Latest local checks: an earlier run passed API suites for Phases 02, 04 and 05, and the targeted legacy quarantine test passed. A full API rerun in this execution was BLOCKED at synthetic sign-in by AuthRetryableFetchError (fetch failed), before the cases ran; the Phase 06 positive upload test also remains blocked by the deployed validator mismatch. Vitest: 6 files / 25 tests PASS; TypeScript, ESLint, production build PASS. An earlier authenticated Playwright run passed the read-only Files/service/Finance surfaces, axe scans, keyboard focus and overflow checks at 360, 390, 768, 1024 and 1440 px; security and Finance Playwright regression tests and the default backend-disabled E2E smoke also passed. A repeat of the read-only document test in this execution was BLOCKED before sign-in because the login button remained disabled while Supabase Auth was unreachable. No screenshots from the latest attempt were produced; the requested sanitized screenshots remain NOT RUN in the current workspace. Preview/print/download of accepted files, file-format matrix, metadata editing, archive/restore, avatars, actual attachments, retries/concurrency and 25 MiB runtime benchmark remain NOT RUN or BLOCKED because no accepted document can currently be finalized. pgTAP remains BLOCKED (Docker unavailable and prohibited). No production readiness is claimed.



### Phase 06.1 post-deployment acceptance update (2026-12-21)

The owner-approved validator deployment completed on archiveflow-dev (eoqmuzqqjwxdnhyewaba). Supabase CLI read-only verification reports validate-client-document ACTIVE at version 3 with verify_jwt=true. The source was checked against SHA-256 E2C8862490CEC452BA4FCF8085EAADCB00EBFB10A9D2762591B1445CA3A22FCC immediately before deployment. No other function or database migration was deployed.

Live acceptance remains BLOCKED by Auth connectivity from this execution environment. The full synthetic API suite failed at sign-in with AuthRetryableFetchError (fetch failed) before test cases ran; a direct Auth health probe and two bounded retries also failed at network fetch. No API test fixtures were changed in this run. The authenticated document Playwright rerun likewise could not reach sign-in; no screenshots were produced. Local Vitest 6 files/25 tests, typecheck, ESLint, production build, and backend-disabled Playwright smoke (1 test) passed. This is not evidence that positive upload/finalization, preview, download, printing, metadata edit, attachments, client photos, archive/restore, invalid file handling, retry/concurrency, signed URL expiry, or the 25 MiB benchmark pass. pgTAP remains BLOCKED. Phase 06.1 is PARTIAL; Phase 07 is not ready.

### Phase 06.1 acceptance addendum — Storage deletion and browser coverage (2026-12-21)

**Storage DELETE finding:** The original assertion treated `error === null` as proof of deletion. Storage RLS may instead return a successful response with an empty `data` list for an object hidden from the caller. The migration's only authenticated DELETE policy is restricted to an AAL2 administrator acting on an owned document in `failed` state after the 24-hour creation and 1-hour update cooldowns. Available and archived documents do not qualify. No policy or grant was changed.

The API regression now accepts either an explicit Storage denial or a no-error empty deletion list, rejects any returned object, and independently checks the accepted object's metadata status/SHA-256 and re-downloads and hashes its bytes after each available-state DELETE attempt; after archived-state attempts it restores the row and verifies the same bytes. Coverage includes owner administrator AAL2, second administrator AAL2, non-admin, anonymous, owner administrator AAL1, and available plus archived states. The suite passed, so the observed null-error response is a false-negative in the former assertion, not evidence of deletion. Integrity checks passed after attempts and after restore. No Storage object was removed by this test.

**Executed in this run:** `npm run test:security-api` PASS (4 files, 5 tests); `npm test -- --run` PASS (6 files, 25 tests); `npm run typecheck` PASS; `npm run lint` PASS; `npm run test:e2e:documents` PASS (2 tests; PDF preview/print/download SHA, PNG/JPEG/JPG upload, image controls, metadata edit, client photo, invalid/unsupported/oversize client rejection, archive, accessibility and 360/390/768/1024/1440 px overflow checks); `npm run test:e2e:finance` PASS (1 test). The authenticated document run produced sanitized synthetic screenshots in ignored Playwright results for document and image preview and Files/service/finance attachment surfaces.

The first `npm run test:e2e:security` run failed only because its Finance heading locator accepted the loaded heading but not the existing component's `Финансы клиента` fallback heading when financial data was unavailable. The locator was updated to accept either visible heading; the second run passed (1 authenticated security test), including TOTP, AAL2 session persistence, protected routes and logout. This test correction does not relax authorization assertions.

**Outstanding:** 25 MiB accepted-file Edge Function benchmark; true server-side maximum-size transfer/hash timing; actual service, expense and payment attachment mutation lifecycle; retry and upload-vs-cleanup concurrency race; signed URL expiry; owner-specific MFA/recovery; pgTAP (Docker unavailable/prohibited); and malware scanning remain not accepted. The browser test's 25 MiB+1 case verifies client-side rejection, not server maximum acceptance. No remote database, policy, bucket, function, or Storage object was mutated in this run. Phase 07 remains not ready.

The final screenshot-generation rerun initially exposed that repeated synthetic runs can leave the avatar already set, changing the upload action label. The E2E locator now supports both add and replace states. The rerun passed both document tests (2/2) and regenerated the sanitized screenshots listed above. This test fix does not change application authorization or retention behavior.

### Phase 06.2 acceptance — final development run (2026-12-21)

**Development acceptance: PASS for covered workflows; remaining tests are listed below.** The latest synthetic API run passed 4 files / 7 tests. It covered existing Phase 02/04/05 suites and Phase 06 owner/AAL2, archive, audit and Storage tests; association attach/detach for service, expense and payment; duplicate attach idempotency; cross-client and cross-owner rejection; association persistence through archive/restore; signed-link expiry; and deletion/replacement denial. The authenticated document Playwright run passed 2 tests, including actual Files-workspace association attach/detach and reload checks for all three target types, multiple files with per-file progress, drag-and-drop, interrupted upload retry, format-specific download hashes, archive, photo replacement/removal, accessibility and five viewport widths. Security Playwright passed 1 test, Finance Playwright passed 1 test, and backend-disabled Playwright passed 1 test. Unit tests passed 6 files / 25 tests. Typecheck, lint, production build and `git diff --check` passed. Wrangler still emits a non-fatal `EPERM` trying to write its profile log; worker and browser builds completed.

One accepted maximum-size PDF (25 MiB / 26,214,400 bytes) was uploaded, server-validated, SHA-256 checked, downloaded and hash-checked. The Edge invocation was asserted to complete under 60 seconds. Edge memory/CPU metrics are not observable from this client run. The large accepted synthetic object is retained because accepted documents are archive-only; the idempotent request ID prevents another 25 MiB upload on rerun. Existing signed URLs remain usable after archive until their 60-second expiry; new document download authorization is denied after archive. A 2-second link was rejected after its expiry.

A read-only AAL2 query returned 127 document metadata rows: 62 available (26,232,855 recorded bytes), 20 archived (5,896 bytes), and 45 incomplete (1,179 bytes), 26,239,930 bytes total (about 25.024 MiB). These are database-recorded sizes, not a physical Storage inventory. Rows may have missing objects and Storage may have orphan objects; archived/incomplete objects are intentionally hidden from ordinary download/list access. The project-wide physical bucket total remains unknown. A local CLI query could not be started because Supabase CLI failed before command execution while attempting to write `C:\Users\Lenovo\.supabase\telemetry.json`; no CLI login, database password, credential, or object was changed.

**Remaining acceptance gaps:** upload-versus-cleanup race for a reservation older than 24 hours (cannot safely backdate without database mutation or wait a day); provider-wide physical Storage usage/orphan reconciliation; physical Edge memory/CPU metrics; the service/finance row-local attachment panel itself was inspected and screenshotted, but actual CRUD was exercised through the Files association manager and guarded API RPC; and pgTAP, which remains BLOCKED because Docker is prohibited/unavailable. No cleanup or permanent deletion was run. Synthetic fixture rows/files remain retained.

**Production checklist remains open:** malware detection and unsafe PDF handling; owner-specific MFA/password recovery; independent database and private Storage backup/restore; retention and audited cleanup procedures; physical provider quota monitoring; incident response/privacy review; and pgTAP in a permitted environment. No production data, deployment, migration, policy, or Edge Function change occurred. Phase 07 was not started.

**Repeatability note:** The API suite uses stable synthetic request identifiers for idempotent fixtures, including the retained 25 MiB acceptance object, so reruns reuse existing reservations rather than upload another large object. Browser acceptance handles existing avatar state and waits for the authenticated workspace before checking client routes; it uses synthetic fixtures and leaves accepted documents retained.

### Phase 06.3 final stabilization (2026-12-21)

**Executed results:** ESLint PASS; TypeScript typecheck PASS; Vitest PASS (6 files / 35 tests); production build PASS; `git diff --check` PASS. The build completed with the known non-fatal Wrangler profile-log `EPERM` warning. `npm run test:security-api` PASS (4 files / 9 tests). Authenticated document Playwright PASS (3 tests), synthetic security Playwright PASS (1), finance Playwright PASS (1), and backend-disabled Playwright PASS (1). Document browser assertions cover private upload, PDF preview/print/download/archive, metadata edits, photo replacement/removal with old files retained, direct row-level service/expense/payment association attach/detach and reload persistence, plus Axe and 360/390/768/1024/1440 px layout checks. The suite emits sanitized synthetic screenshots in ignored Playwright output. The initial unprivileged remote-auth attempt stalled; the authorized network-enabled run completed. A first attempt had a port conflict because the document test itself owns its Vite server; no duplicate webServer was added to the test config.

**Secret scanning:** Gitleaks 8.30.1 was downloaded from the official Windows release and archive SHA-256 checked against `d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e`. The all-ref history scan covered 45 commits and reported zero findings. The pre-commit working-diff scan also reported zero findings; it emitted only Git line-ending warnings. No secret values were output.

**Latest RLS-scoped synthetic inventory:** two approved synthetic owners; 198 metadata rows / 26,264,016 recorded bytes: 114 available, 27 archived, 42 uploading, 15 failed. Ordinary authenticated Storage RLS exposed 114 available objects / 26,251,278 bytes. There were zero missing available objects, unexpected visible objects, available size/MIME mismatches, or non-failed path mismatches. Fifteen failed legacy path mismatches remain quarantined. This RLS view cannot count archived/incomplete physical objects. A prior full read-only SQL snapshot, before the newest browser fixtures, found 188 metadata rows / 26,260,418 bytes and 164 physical objects / 26,258,418 bytes, with no physical orphans; 24 metadata rows had no object. Twenty-two metadata/object size or MIME mismatches were all in failed/uploading rows. This snapshot is historical, not the current physical total. A fresh SQL reconciliation was attempted read-only against the exact project but blocked because this CLI process lacks a Supabase access token. No login or credential was requested. Provider-wide usage and remaining quota remain unknown.

**25 MiB metrics:** the existing 26,214,400-byte PDF was reused and re-downloaded; SHA-256 matched. Latest client-observed download was 1,417 ms; local SHA-256 was 74 ms. Validation time was not measured in this rerun because the stable fixture was already available. Edge CPU and memory are unavailable from client telemetry. The API rejected a reservation for 25 MiB + 1 byte and confirmed no row persisted; a separate over-limit object transfer was not attempted.

**Remaining development blocker:** upload-vs-stale-cleanup concurrency remains BLOCKED because proving it safely requires a reservation that becomes stale naturally and actual cleanup removes an object. No timestamp was backdated and no object was deleted. The isolated safe test plan is in `PHASE06_REMAINING_ACCEPTANCE.md`. pgTAP remains BLOCKED because Docker is prohibited. Phase 06.3 final development acceptance and Phase 07 readiness are NO-GO until the stale-cleanup race is safely resolved; this is separate from the production-only checklist.

### Phase 06.4 fixture preparation (2026-12-21)

The owner authorized fixture creation only. Five <630-byte valid synthetic PDFs were reserved/uploaded under the existing synthetic `qa-admin` and synthetic finance client on `archiveflow-dev`. Their IDs, request IDs, paths, initial `uploading` status, exact database timestamps, local expected SHA-256, and computed eligibility times are in `apps/web/supabase/tests/fixtures/phase064-stale-cleanup.json`. The preparation script refuses to target another account/project and refuses to create duplicates if the manifest exists. The API client was limited to the expected project origin. No validator, expiry transition, cleanup, archive, policy change, migration, or function deployment was invoked.

The read-only baseline test passed (1 test) and verified all five metadata rows are owner/client/path-bound, remain `uploading`, retain `sha256 = null`, and cannot be downloaded while incomplete. The other five concurrency/cleanup tests are intentionally skipped until their time boundary and explicit cleanup gate are met. No test is recorded as passing for retry/expiry or destructive cleanup races.

Exact strict time gates (Moldova UTC+02:00): first stale retry/expiry race is not eligible before `2026-12-22 21:56:49.228`; all five together after `21:56:53.087`. The storage deletion cooldown is one hour after the expiry transition updates `updated_at`; if transitioned at the earliest boundary, all three cleanup fixtures are not eligible before `2026-12-22 22:56:53.087`. Add one hour plus one second to the actual expiry `updated_at` if transition occurs later.

The destructive tests require both `PHASE064_RUN_STALE_RACES=true` and `PHASE064_CLEANUP_APPROVED_IDS` listing the exact three fixture IDs. Maximum approved-plan deletion is three fixture-specific objects (1,873 bytes total), with no path outside the manifest allowed. The remaining two fixtures are non-destructive. The test file includes barriers to align RPC/upload/function starts and asserts final status, no unrelated paths, download hash when available, and completion RPC evidence. The owner-side read-only SQL query is `apps/web/supabase/tests/queries/phase064_read_only_reconciliation.sql`.

A source review confirms a cooldown usability defect: stale expiry updates `updated_at`, but the same cleanup flow immediately invokes audit/delete logic that requires the timestamp to be at least one hour old. The initial cleanup attempt therefore marks the stale row failed then stops at the cooldown; it does not delete an object. A retry after the cooldown can proceed. No security control was weakened or remote policy changed.

CLI-based full physical reconciliation remains blocked in this process by the absent Supabase CLI access token. No login or credential was requested. Browser/API metrics do not expose Edge CPU or memory. Supabase documents invocation duration and Dashboard Edge Function metrics for execution time/CPU/memory; owner Dashboard access is needed to observe them. Direct oversized Storage-object rejection was not exercised because it would require another >25 MiB transfer; database reservation and browser cap checks are distinct from that server-layer test. pgTAP remains blocked without Docker.
Document cleanup cooldown behavior has deterministic local unit coverage for the strict one-hour boundary, clock safety margin, malformed timestamps and pending user messaging. Authenticated Playwright checks the interrupted-upload recovery control. Destructive stale-cleanup concurrency acceptance remains separately gated and must use only the prepared manifest fixtures after natural eligibility and an approved fixture-specific preflight.
