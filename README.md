# ArchiveFlow CRM

Phase 01 foundation for a private archival research CRM and an isolated synthetic-data portfolio demo. No cloud resources, external accounts, or production data are used by this repository.

## Status

Phase 02.3 foundation: responsive shell, fail-closed login UI, and placeholder sections; business workflows are not implemented. See [project overview](docs/PROJECT_OVERVIEW.md), [architecture](docs/ARCHITECTURE.md), and [roadmap](docs/ROADMAP.md).

## Local prerequisites

Node.js 22.21.1 and npm 10.9.4 were used. Owner confirmed dependencies and `package-lock.json` are present. Run `npm ci` from `apps/web` to reproduce; no pending esbuild/workerd scripts have been approved. Do not put secrets or customer data in this repository.

## Development

From `apps/web`, run `npm run dev` for the local Vite/Workers runtime, `npm run typecheck`, `npm run lint`, `npm test`, or `npm run build`. Default locale is Russian. Cloudflare's optional `Request.cf` lookup uses a local placeholder when DNS is unavailable. E2E requires Playwright Chromium; see [test strategy](docs/TEST_STRATEGY.md) for verified results and limitations.

## Privacy

Use synthetic records only. Never commit `.env` files, exports, backups, uploaded documents, or real customer information. See [security](docs/SECURITY.md), [privacy](docs/PRIVACY.md), and [backup/recovery](docs/BACKUP_RECOVERY.md).

## License

No license has been selected. Do not assume reuse rights until one is added.
