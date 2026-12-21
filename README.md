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

## Phase 06 document management status

Migrations 005 and 006 are owner-confirmed applied to the development project `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`). The approved `validate-client-document` Edge Function is active with JWT verification enabled. The Files workspace supports synthetic PDF/JPEG/PNG upload, preview, download, print, metadata, archive/restore, client photos, and service/expense/payment associations. Phase 06.2 API and browser acceptance passed for covered workflows; remaining development gaps and production requirements are recorded in [TEST_STRATEGY.md](docs/TEST_STRATEGY.md). No production readiness is implied. Use synthetic files only.

Latest covered checks: API (4 files / 7 tests), unit (6 files / 25 tests), document Playwright (2), security Playwright (1), finance Playwright (1), backend-disabled Playwright (1), typecheck, lint, and production build. A synthetic 25 MiB PDF passed server validation and download hash verification. Provider-level physical Storage consumption remains unknown; database metadata totals are documented in the test strategy. Phase 07 has not started.

## License

No license has been selected. Do not assume reuse rights until one is added.
