# Roadmap

## MVP scope

Owner-only CRM with clients/contacts, lead history, orders/stages, institution directory, tasks, private document metadata/storage, payments/expenses with exact arithmetic, basic dashboard, Russian/English/Romanian foundation, audit, access controls, and backup/export workflow.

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
| P0 | Private file lifecycle | Phase 06 local UI/schema/API/browser work prepared; remote migration, API and browser acceptance pending |
| P1 | Dashboard/reporting and localization | responsive, locale, accessibility evidence |
| P1 | Client-centric dashboard and primary navigation | implemented locally; verify live queries after migration approval |
| P1 | Files and family tree | Files in Phase 06; family relationship model remains future scope |
| P1 | Implement remaining CRM modules | tasks, reports and backup/export remain future work |
| P1 | Encrypted export/restore | isolated restore drill and checksums |
| P2 | Synthetic public demo | independent env and isolation proof |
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
9. Phase 06 private client documents (local implementation and migration prepared; live database/storage and acceptance checkpoint pending).
10. Future approved work: family relationships, tasks, reporting, export/recovery, and production readiness review.
11. Website intake remains a separate integration decision; current public website and Formspree configuration are unchanged.

Future scope includes configurable workflows/currencies, advanced reporting, optional R2, notification automation, import/export, and website ingestion. Dependencies between milestones remain subject to architecture spike and cost review.

### Phase 06 scope (2026-12-20)

Following the approved roadmap's next unimplemented P0, Phase 06 implements private client document lifecycle in the existing Files tab. Phase 06.2 adds server-side signature/size/MIME/hash validation, idempotent retries, stale incomplete upload cleanup, and service-only finalization locally. The corrected migration remains unapplied and its Edge Function undeployed. The owner has verified migration history and dry-run locally; this agent could not access the CLI session. Remote schema/policy inventory and runtime/resource tests remain outstanding. Migration application is **NO-GO** until preflight review and Edge Function behavior are complete. Preview/printing, client photos, and service-level file association are not yet implemented. Malware detection, production retention/legal decisions, independent backups, and recovery drills remain gates before real documents.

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
