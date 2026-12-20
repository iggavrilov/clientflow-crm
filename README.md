# ArchiveFlow CRM

Local foundation for a private archival research CRM and an isolated synthetic-data portfolio demo. The owner authorized one dedicated Supabase Free development project; no production data or deployment is connected.

## Status

Phase 03 client and incoming-request workflows and Phase 04 client workspace are accepted for development on `archiveflow-dev`. The three approved Phase 04 migrations are applied, and synthetic API/security and authenticated browser acceptance passed. Files, Finance, and Family Tree remain planned surfaces. Production readiness is not approved. See [requirements](docs/REQUIREMENTS.md), [database design](docs/DATABASE_DESIGN.md), [security](docs/SECURITY.md), [test strategy](docs/TEST_STRATEGY.md), and [roadmap](docs/ROADMAP.md).

## Local prerequisites

Node.js 22.21.1 and npm 10.9.4 were used. Owner confirmed dependencies and `package-lock.json` are present. Run `npm ci` from `apps/web` to reproduce; no pending esbuild/workerd scripts have been approved. Do not put secrets or customer data in this repository.

## Development

From `apps/web`, run `npm run dev -- --host 127.0.0.1` for the local Vite/Workers runtime, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, or `npm run build`. Local Supabase values belong in ignored `.env.local`; copy names from `.env.example` and use only a publishable key. Default locale is Russian. Database RLS plus MFA AAL2, not frontend route state, authorizes CRM data. See [security](docs/SECURITY.md) for environment status and migration procedure.

## Privacy

Use synthetic records only. Never commit `.env` files, exports, backups, uploaded documents, or real customer information. See [security](docs/SECURITY.md), [privacy](docs/PRIVACY.md), and [backup/recovery](docs/BACKUP_RECOVERY.md).

## License

No license has been selected. Do not assume reuse rights until one is added.
### Phase 04.1 status

The Phase 04 client workspace, restore correction, and service-reference correction are applied to the development Supabase project only. Synthetic API/security and authenticated browser acceptance passed after the final correction. See `docs/TEST_STRATEGY.md` for test coverage and outstanding checks. Phase 05 has not started.
