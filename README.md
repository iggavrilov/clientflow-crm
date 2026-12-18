# ArchiveFlow CRM

Phase 01 foundation for a private archival research CRM and an isolated synthetic-data portfolio demo. No cloud resources, external accounts, or production data are used by this repository.

## Status

Architecture and requirements are documented; application behavior is not implemented. See [project overview](docs/PROJECT_OVERVIEW.md), [architecture](docs/ARCHITECTURE.md), and [roadmap](docs/ROADMAP.md).

## Local prerequisites

Node.js 22 LTS and npm 10 are the current local baseline. The scaffold is intentionally minimal; install dependencies only after Phase 01 review and architecture decision. Do not put secrets or customer data in this repository.

## Development

The application scaffold is in `apps/web`. Planned commands and dependency versions are deliberately deferred until the Cloudflare compatibility proof of concept in Phase 02. Documentation is in English; the future UI defaults to Russian.

## Privacy

Use synthetic records only. Never commit `.env` files, exports, backups, uploaded documents, or real customer information. See [security](docs/SECURITY.md), [privacy](docs/PRIVACY.md), and [backup/recovery](docs/BACKUP_RECOVERY.md).

## License

No license has been selected. Do not assume reuse rights until one is added.
