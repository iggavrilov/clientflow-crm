# Roadmap

## Current project strategy — private project (2026-12-21)

- Keep ClientFlow CRM as the private product under the current name. The owner confirms `iggavrilov/clientflow-crm` is private; the source backup workflow is documented in [`GITHUB_PUBLICATION.md`](GITHUB_PUBLICATION.md).
- Do not pursue open-source/public publication, public releases, or public naming/trademark research. MIT draft and dependency-license work is suspended. Preserve those prior records as historical preparation only.
- Keep GitHub Actions within free-tier limits, with no credentials or network access to the private Supabase project.
- Phase 06 workflows passed the Phase 06.3 local and synthetic acceptance suite. Final Phase 06.3 development acceptance remains **NO-GO** until upload-versus-stale-cleanup concurrency is safely verified; exact evidence and remaining limits are in [`PHASE06_REMAINING_ACCEPTANCE.md`](PHASE06_REMAINING_ACCEPTANCE.md).
- Phase 07 remains planning-only and **not ready** while that Phase 06 security check is unresolved. No Phase 07 implementation, migration, deployment, or Supabase mutation begins without the owner's explicit approval.

## ClientFlow MVP scope

Client-centric CRM for service businesses with clients/contacts, incoming requests and status history, cases/services, a private document workspace, payments/expenses with exact arithmetic, dashboard, Russian/English/Romanian foundation, audit, access controls, and backup/export workflow. Archival research/document services are the initial use case. The current deployment remains a single-owner workspace; broader positioning does not imply multi-tenant or production readiness.

## Prioritized backlog

| Priority | Item | Exit evidence |
|---|---|---|
| P0 | Cloudflare/Next compatibility spike and hosting decision | representative feature matrix and local/preview build |
| P0 | Postgres schema, RLS threat model, environment isolation | reviewed migrations and deny tests |
| P0 | Auth/session and owner provisioning | MFA and unauthorized access tests |
| P0 | Authentication acceptance | Synthetic TOTP/AAL2, API isolation, persisted session, logout and protected routes pass; owner-account AAL2 and recovery delivery remain separate checks |
| P0 | Client/contact/lead lifecycle | Phase 03.1 development acceptance passed; owner-specific MFA/recovery and production review remain open |
| P0 | Client-centric case workspace | Phase 04 development acceptance passed; owner-specific MFA/recovery and production review remain open |
| P0 | Client service items, stage workflows, institution/service directories | Phase 04.1 migration and synthetic API/browser acceptance passed; pgTAP remains blocked |
| P0 | Exact ledger calculations | Phase 05.1 development acceptance passed with the partial scenarios listed in `TEST_STRATEGY.md` |
| P0 | Private file lifecycle | Phase 06 workflows passed; final Phase 06.3 is NO-GO pending safe upload-versus-stale-cleanup concurrency verification; provider usage and production gates remain open (see `PHASE06_REMAINING_ACCEPTANCE.md`) |
| P1 | Dashboard/reporting and localization | responsive, locale, accessibility evidence |
| P1 | Client-centric dashboard and primary navigation | implemented locally; verify live queries after migration approval |
| P1 | Files and family tree | Files in Phase 06; family relationship model remains future scope |
| P1 | Implement remaining CRM modules | tasks, reports and backup/export remain future work |
| P1 | Encrypted export/restore | isolated restore drill and checksums |
| P2 | Synthetic public demo | **Suspended** under the private-only project strategy; do not implement without renewed owner direction |
| P2 | Website intake Worker | abuse, idempotency, failure, rollback proof |

## Milestones

1. Phase 01 foundation.
2. Phase 02 application foundation; local runtime validation completed, authentication acceptance remains open.
3. Phase 02.3 local runtime validation (completed with documented E2E limitations).
4. Phase 02.4/02.7 reviewed schema application and database catalog security verification (completed for `archiveflow-dev`).
5. Phase 02.8 synthetic authentication and API security acceptance completed; pgTAP remains blocked by unavailable Docker, and owner-account current AAL2/recovery remain unverified.
6. Phase 03 clients and incoming requests (development migration, synthetic API, authenticated browser, accessibility, and requested viewport checks passed).
7. Phase 04 client-centric case management (development migration, synthetic security/API, and authenticated browser acceptance passed; pgTAP remains blocked).
8. Phase 05 client-centric financial management (approved migrations applied and development acceptance passed with documented partial coverage).
9. Phase 06 private client documents (development schema, validator deployment and synthetic acceptance completed for covered workflows; Phase 07 remains gated by outstanding acceptance gaps and owner approval).
10. Future approved work: family relationships, tasks, reporting, export/recovery, and production readiness review.
11. Website intake remains a separate integration decision; current public website and Formspree configuration are unchanged.

Future scope includes configurable workflows/currencies, advanced reporting, optional R2, notification automation, import/export, and website ingestion. Dependencies between milestones remain subject to architecture spike and cost review.

### Phase 06 scope (2026-12-20)

Following the approved roadmap's next unimplemented P0, Phase 06 implements the private client document lifecycle in the existing Files workspace. Migration 006 is owner-confirmed applied and the validator is deployed on the development project with JWT verification enabled. The Phase 06.3 synthetic API/browser suites passed (4 API files/9 tests; 3 document browser tests; security, finance and backend-disabled browser tests each passed). Service/expense/payment row controls are tested directly. Final Phase 06.3 acceptance remains NO-GO for the upload-versus-stale-cleanup race; provider-wide usage is unavailable, and production gates remain open. See `PHASE06_REMAINING_ACCEPTANCE.md` and `TEST_STRATEGY.md`.

## Proposed Phase 07 plan — not started

This is a planning outline based on existing roadmap candidates only. The owner must approve a concrete Phase 07 scope before implementation.

1. Resolve the Phase 06 upload-versus-stale-cleanup concurrency blocker in `PHASE06_REMAINING_ACCEPTANCE.md`, or obtain an explicit owner decision based on a reviewed safe test plan. Do not backdate timestamps or perform unapproved cleanup.
2. Select one next product capability from the existing backlog. Family relationships are a candidate because the client workspace has a planned Family Tree area; tasks/reports and encrypted export/recovery remain later candidates. Confirm user stories, privacy boundaries, and success criteria first.
3. Produce a Phase 07 architecture/security design: client relationship model, ownership constraints, RLS/AAL2, audit behavior, archival semantics, migration/backfill safety, accessibility, and synthetic test fixtures.
4. Implement locally against the existing architecture. Add unit, API/RPC, RLS, browser, keyboard/accessibility, and responsive tests. Do not change deployed Supabase resources.
5. If a schema migration is needed, prepare and checksum it locally, perform read-only preflight, and stop for explicit owner approval before any remote apply.
6. Complete functional and security acceptance with synthetic data, document all remaining gaps, and await approval before a later phase.

## Phase 04 local implementation status (2026-12-20)

- Main navigation is dashboard, clients, and settings/directories. Incoming requests remain reachable from a client record and their existing direct route.
- The client detail route is a tabbed workspace. Overview displays expanded identity fields, contacts, case state and stage progress; Services and Documents supports client-linked service creation/editing, status/reference updates, filtering, sorting, archive/restore; History reads the database-generated timeline. Files, Finance, and Family Tree are explicitly non-operational planned sections.
- Dashboard metrics use clients, case state, service status and expected dates. Directory UI configures per-owner service catalog, institutions, and workflow stages.
- Migration `202612190002_phase04_client_workspace.sql` is local only. Do not link/apply/push any remote migration as part of Phase 04 implementation. Phase 04.1 requires exact target/history/dry-run/security review and explicit owner approval.
- Typecheck, lint, 12 unit tests, production build, and backend-disabled UI Playwright pass. The final production build used a workspace-local Wrangler config path and emitted no Wrangler permission or chunk-splitting warning. Authenticated API tests and pgTAP are not run because the remote schema is unchanged and Docker is unavailable.

## Phase 03.1 acceptance (2026-12-19)

- The owner authorized the single additive migration `202612190001_phase03_clients_inquiries.sql` for `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`) after target, history, dry-run, schema, grant, function, and backfill preflight. Exactly that migration was applied through the Supabase CLI. Local and remote history match; dry run is up to date.
- Catalog verification passed for all expected tables/RLS, ownership constraints, AAL2 policies, triggers, RPC privileges, audit controls, and unchanged synthetic administrator roles. No policies or table grants were expanded.
- Synthetic PostgREST security and Phase 03 workflow suite passed. Typecheck, lint, unit tests, production build, and backend-disabled UI Playwright passed.
- Authenticated browser test completed TOTP/AAL2 and client/request actions, axe checks, and responsive checks at 360/390/768/1024/1440 px; session reload/logout/protected-route assertions passed. See `TEST_STRATEGY.md` for details.
- pgTAP remains blocked because Docker is unavailable and prohibited. Owner-specific MFA/recovery and production security acceptance remain outstanding.
- At the Phase 03.1 checkpoint, Phase 04 had not started; the owner later approved local Phase 04 development. Remote Phase 04 migration application remains gated on separate Phase 04.1 approval.

## Phase 04.1 acceptance status (2026-12-20)

The approved Phase 04 migration is live in `archiveflow-dev`; post-migration catalog checks passed. Authenticated API validation exposed a client restore failure caused by duplicate insertion of existing case stages. A local corrective migration is prepared but not applied. Phase 04 functional acceptance and Phase 05 readiness remain blocked on separate approval and validation of that correction. pgTAP and authenticated browser/accessibility tests remain outstanding.
### Phase 04.1 acceptance checkpoint (2026-12-20)

- Workspace, archive-restore, and service-reference migrations are applied to `archiveflow-dev`; post-apply history matches local and dry run reports up to date.
- The complete synthetic API security suite passed (2 files/2 tests). Authenticated Playwright, accessibility, session, keyboard, TOTP, and requested viewport checks passed. Typecheck, lint, unit tests (4 files/12 tests), production build, and backend-disabled Playwright passed. The build logged a non-fatal Wrangler AppData `EPERM` warning.
- Requested service references (`N.0`, `N.1`, `N.2`) are verified by the passing API suite. pgTAP remains blocked by unavailable/prohibited Docker. Owner-specific MFA/recovery and production acceptance remain open; Phase 05 is not approved or started.
- pgTAP is blocked by unavailable/prohibited Docker. Owner-specific MFA/recovery and production acceptance remain open. Phase 05 remains gated.
# Phase 05 — local financial management (2026-12-20)

- Implemented the client workspace Finance tab, exact currency-separated calculations, service fees/conditions, planned government fees, expense records, receipts/refunds, allocations, corrections, conversion snapshots, financial history, client statement printing/CSV, and owner-scoped dashboard metrics locally.
- Prepared additive migration `202612200003_phase05_financial_management.sql`. It is not applied to archiveflow-dev. The migration-dependent API/browser checks and pgTAP evidence remain pending. pgTAP requires a local Supabase stack/Docker, which is unavailable and prohibited.
- Historical Phase 04 checkpoint; superseded by the Phase 05.1 final acceptance and Phase 06 scope records below.

### Phase 05.1 pre-application checkpoint (superseded by final status below)

- Confirmed the approved `202612200003_phase05_financial_management.sql` file and SHA-256 locally. Remote preflight is blocked because the pinned CLI cannot find a private Supabase access token in its local authenticated profile; no remote migration command mutated the database.
- Prepared a separate, unapproved service-outcome correction because `completed` alone must not trigger a success fee. It is kept outside `supabase/migrations` so the approved migration dry run still has exactly one candidate. No existing completed rows are to be inferred as successful.
- The Finance UI/API now presents explicit service outcome separately and asks for confirmation before refund attempts, showing allocated and currently refundable amounts. Database protections remain unverified until separate migration approval/application and live synthetic tests.
- This pre-application checkpoint is superseded by the Phase 05.1 final acceptance below; the owner subsequently approved Phase 06 local development.

### Phase 05.1 final acceptance status (2026-12-20)

Both approved financial migrations, `202612200003_phase05_financial_management.sql` and `202612200004_phase05_service_outcomes.sql`, are applied to `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`) and the remote dry run is up to date. The 003 syntax correction was approved and checksum-verified after the first transaction rolled back cleanly. Post-migration catalog and synthetic API security suites passed. Finance authenticated browser acceptance covers synthetic MFA, read views, safe CSV, explicit outcome control, confirmation UX, axe, and target viewports; not every financial write dialog was exercised in-browser. pgTAP remains blocked without Docker. Owner MFA/recovery and production security acceptance remain outstanding. Phase 05.1 is development-accepted with documented partial coverage; Phase 06 local development has since been approved, while remote migration/storage acceptance remains pending.

## Phase 06.1 acceptance checkpoint (2026-12-20)

The approved Phase 06 migration 005 is applied to the development project and the validator function is deployed with JWT verification enabled. Remote catalog checks passed, but live synthetic upload acceptance found a document reservation UUID/path mismatch. Corrective migration 006 is prepared locally and is not applied; its current checksum is `E7946713EB4B1F09B8E0661E0D3AC652F01530941EACD92CF478C7CC55D92A57`. Phase 06.1 remains blocked pending approval and successful rerun. Production readiness is not established.

### Phase 06.1 preflight update

Migration 006 remains the sole pending migration. A SQL review added a path-consistency check before existing reservation retry or return. This changed its checksum; the prior approval covers the earlier version only. The latest read-only dry run could not connect to Postgres due missing/invalid CLI database-password authentication. No migration was applied. See `TEST_STRATEGY.md` for current hash and exact blocker.

### Phase 06.1 acceptance checkpoint (2026-12-21)

Migration 006 is owner-confirmed applied and history is current. The local validator metadata-shape correction is unit-tested, but the deployed Edge Function remains at the previous implementation until separately approved deployment. Phase 06.1 is therefore PARTIAL and Phase 07 is NOT READY. Remaining gates include live successful PDF/JPEG/PNG lifecycle, file preview/print/download, metadata and association workflows, archive/restore, avatar behavior, retry/concurrency/cleanup, signed URL expiry, maximum-size benchmark, broader authenticated accessibility and service/finance attachment tests, and pgTAP.

### Phase 06.1 final checkpoint update (2026-12-21)

The corrected validator is deployed to the development project as active version 3 with JWT verification enabled. Local regressions pass; live Auth-dependent API and Playwright acceptance is blocked by network fetch failures. Phase 06.1 remains PARTIAL, with document workflow validation outstanding. Do not begin Phase 07 until the owner reviews the acceptance report and explicitly approves it.

### Phase 06.1 acceptance checkpoint — 2026-12-21 (supplement)

The API deletion assertion defect is corrected and the synthetic regression passes with integrity verification after each role's delete attempt. Document browser tests pass for the implemented local flows and requested viewport widths. Typecheck, lint, and unit tests pass. The authenticated security Playwright rerun passed (1 test); maximum-size Edge runtime, attachment mutation, signed URL expiry, upload-cleanup concurrency, and pgTAP remain open. Keep Phase 07 gated until these remaining acceptance items and the final security browser result are recorded.

### Phase 06.2 final development acceptance (2026-12-21)

- **GO — Phase 06 development acceptance for covered workflows.** Latest API (4 files / 7 tests), unit (6 files / 25 tests), authenticated document Playwright (2), security Playwright (1), finance Playwright (1), backend-disabled Playwright (1), typecheck, lint and build passed. Document suite covers formats, hashes, multi-upload progress, drag/drop, retry, associations/reload/detach, archive/restore, photos, accessibility and responsive viewports.
- The 25 MiB synthetic PDF passed server validation and round-trip hash checks; invocation was under the 60-second assertion. One 25 MiB object remains under archive-only retention. Metadata sum: 26,239,930 bytes / 127 rows; exact provider-level usage is unknown. No physical Storage inventory or cleanup was performed.
- **NO-GO — Phase 07 development readiness checkpoint.** Upload-versus-stale-cleanup concurrency, physical storage reconciliation and attachment controls inside the service/finance rows need follow-up before the next phase starts. Phase 07 was not started.
- **NO-GO — production readiness.** Malware scanning/PDF handling, owner MFA/recovery, backups and restore drills, retention/cleanup operations, provider quota monitoring, incident/privacy response and pgTAP in a permitted environment remain outstanding. Docker is prohibited; no paid service was introduced.
- No migration 005/006 reapplication, new migration, remote policy change, Edge Function deployment, account modification or object deletion occurred.

### Phase 06 CI remediation acceptance supplement (2026-12-21)

- **PASS — private GitHub backup and CI remediation.** The owner verified that commit `a461f35` is present on private `iggavrilov/clientflow-crm` and that run `50826365749` succeeded in 1 minute 16 seconds. All steps passed, including npm tests, production build, Chromium setup, and Playwright E2E. Local and remote `main` match at `a461f35`.
- This result does not close Phase 06 document stabilization gaps above or change the NO-GO Phase 07 development and production readiness decisions.
