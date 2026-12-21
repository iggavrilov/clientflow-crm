# ArchiveFlow CRM

Local foundation for a private archival research CRM and an isolated synthetic-data portfolio demo. The owner authorized one dedicated Supabase Free development project; no production data or deployment is connected.

## Status

Phase 03 client and incoming-request workflows, Phase 04 client workspace, and Phase 05 client financial management are accepted for development on `archiveflow-dev`. The approved Phase 04 and Phase 05 migrations are applied. Synthetic API/security and authenticated browser acceptance passed, with remaining partial checks and blockers documented in the test strategy. Files and Family Tree remain planned surfaces. Production readiness is not approved. See [requirements](docs/REQUIREMENTS.md), [database design](docs/DATABASE_DESIGN.md), [security](docs/SECURITY.md), [test strategy](docs/TEST_STRATEGY.md), and [roadmap](docs/ROADMAP.md).

## Local prerequisites

Node.js 22.21.1 and npm 10.9.4 were used. Owner confirmed dependencies and `package-lock.json` are present. Run `npm ci` from `apps/web` to reproduce; no pending esbuild/workerd scripts have been approved. Do not put secrets or customer data in this repository.

## Development

From `apps/web`, run `npm run dev -- --host 127.0.0.1` for the local Vite/Workers runtime, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, or `npm run build`. Local Supabase values belong in ignored `.env.local`; copy names from `.env.example` and use only a publishable key. Default locale is Russian. Database RLS plus MFA AAL2, not frontend route state, authorizes CRM data. See [security](docs/SECURITY.md) for environment status and migration procedure.

## Privacy

Use synthetic records only. Never commit `.env` files, exports, backups, uploaded documents, or real customer information. See [security](docs/SECURITY.md), [privacy](docs/PRIVACY.md), and [backup/recovery](docs/BACKUP_RECOVERY.md).

## Finance acceptance

Phase 05 financial migrations are applied to the development project only. Financial records use exact decimal/minor-unit arithmetic, remain currency-separated, and require administrator AAL2 for writes. The feature does not provide payment processing, tax compliance, or production readiness. See [database design](docs/DATABASE_DESIGN.md) and [test strategy](docs/TEST_STRATEGY.md).

## Phase 06 document work

The client Files tab now has a local implementation draft for private PDF/JPEG/PNG documents. Its database/storage migration and live acceptance remain pending; use synthetic files only. Browser-side signature checks are not a security scanner. See [security](docs/SECURITY.md), [privacy](docs/PRIVACY.md), and [test strategy](docs/TEST_STRATEGY.md).

## License

No license has been selected. Do not assume reuse rights until one is added.
### Phase 04.1 status

The Phase 04 client workspace, restore correction, and service-reference correction are applied to the development Supabase project only. Synthetic API/security and authenticated browser acceptance passed after the final correction. See `docs/TEST_STRATEGY.md` for test coverage and outstanding checks. Phase 05 implementation is local; migration `202612200003_phase05_financial_management.sql` remains gated on Phase 05.1 preflight and the prepared service-outcome correction requires a separate approval.
# Phase 05 finance module (local only)

The client workspace now contains a local Finance tab for service fees, conditional due dates, planned government fees, expenses, payments, refunds, allocations, exchange-rate agreements, financial history, and client statements. All summary amounts are grouped by currency. Amount arithmetic uses integer minor units in TypeScript and `numeric(18,2)` in PostgreSQL.

Migration `apps/web/supabase/migrations/202612200003_phase05_financial_management.sql` is prepared but **not applied** to any remote database. After a separate Phase 05.1 approval, verify its checksum and target, inspect migration history, and run the supported dry-run before remote application. The migration-dependent API suite is `apps/web/supabase/tests/api/phase05.api.test.ts`; its credentials and fixtures must remain synthetic and local.

Phase 05 does not provide payment processing, tax invoice compliance, cloud receipt uploads, automatic exchange rates, or production readiness. See `docs/TEST_STRATEGY.md` and `docs/DATABASE_DESIGN.md` for the calculation and validation details. `npm run test:e2e:finance` is prepared for migration-approved synthetic AAL2 browser acceptance and must not run until its synthetic client fixture is configured.

## Phase 06 local document UI update

The client Files tab now has an expanded local UI for bulk selection/drag-drop, per-file progress, same-file retry, metadata/categories, custom categories, search/filter/sort, archive/restore, preview, download/print, client photos, and links to service/finance records. The current 005 migration and validator function are still local only. Version history/replacement and service/finance detail-level file lists remain partial. Use synthetic files only; no live document acceptance is implied.

### Phase 06.1 status

Migration 005 is applied to the `archiveflow-dev` development project, but synthetic API acceptance found a document reservation UUID/path mismatch that blocks uploads. Corrective local migration 006 awaits separate approval. The latest local UI includes service/expense/payment attachment panels and metadata-based capacity estimates. Do not use real client documents; see [Phase 06.1 test status](docs/TEST_STRATEGY.md#phase-061-live-development-checkpoint-2026-12-20).

The checksum `E7946713EB4B1F09B8E0661E0D3AC652F01530941EACD92CF478C7CC55D92A57` previously reported for migration 006 was superseded after review found a retry-path consistency edge case. The corrected local file now uses checksum `3E3F506F7E7E6416A38733C8B1B92392EBF9147376BA6B992B316DD61ED4213D`. A fresh remote dry run failed at Postgres authentication (SQLSTATE 28P01), so migration 006 was not applied. The approved old checksum does not authorize the revised SQL.

### Phase 06.1 status

Migration 006 is owner-confirmed applied to the development project. Local database and regression checks pass, and authenticated read-only responsive/accessibility checks passed. Positive document upload/finalization is still blocked by a deployed Edge Function metadata normalization defect; the local fix is tested but awaits separate deployment approval. See [TEST_STRATEGY.md](docs/TEST_STRATEGY.md) for the detailed acceptance status. Phase 07 has not started.

### Phase 06.1 acceptance update

The approved document validator is active at version 3 with JWT verification enabled. Local checks pass, while authenticated document acceptance is blocked by Supabase Auth connectivity from the test environment. Phase 07 has not started. See [TEST_STRATEGY.md](docs/TEST_STRATEGY.md).
