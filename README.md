# ArchiveFlow CRM

Phase 01 foundation for a private archival research CRM and an isolated synthetic-data portfolio demo. No cloud resources, external accounts, or production data are used by this repository.

## Status

Architecture and requirements are documented; application behavior is not implemented. See [project overview](docs/PROJECT_OVERVIEW.md), [architecture](docs/ARCHITECTURE.md), and [roadmap](docs/ROADMAP.md).

## Local prerequisites

Node.js 22.21.1 and npm 10.9.4 were present during Phase 02.1 diagnostics. Install with `npm ci` from `apps/web` once a package lock exists. Do not put secrets or customer data in this repository.

## Development

The application scaffold is in `apps/web`; run `npm run dev` after dependencies are installed. Documentation is in English and the UI defaults to Russian. Lockfile and runtime checks remain blocked by the npm resolver error recorded in the decision log.

## Privacy

Use synthetic records only. Never commit `.env` files, exports, backups, uploaded documents, or real customer information. See [security](docs/SECURITY.md), [privacy](docs/PRIVACY.md), and [backup/recovery](docs/BACKUP_RECOVERY.md).

## License

No license has been selected. Do not assume reuse rights until one is added.
