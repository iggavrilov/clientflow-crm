# ClientFlow CRM

**Clients. Services. Documents. Finance.**

Private, client-centric CRM for managing clients, cases, services, documents, and finances. Built with React, TypeScript, Supabase, and Playwright.

ClientFlow is designed for service-based businesses. Archival research and document services are its first real-world business use case; the shared CRM concepts are intended to work for other professional services too.

## Status

The client, inquiry, case, finance, and private document workflows have development acceptance for the covered scenarios. Current test results and remaining limitations are in [TEST_STRATEGY.md](docs/TEST_STRATEGY.md). Production readiness is not approved. Phase 07 has not started.

## Product

- Client records, multiple contacts, search, duplicate review, archive and restore.
- Incoming requests, case/service workflows, follow-up, and status history.
- Private document upload, validation, preview, download, print, client photos, and links to service and finance records.
- Client-centered finance with expenses, payments, allocations, and currency-separated totals.
- Russian-language interface, with English and Romanian planned.

## Screenshots

These screenshots show the synthetic, backend-disabled login screen and contain no account or client data.

| Desktop | Mobile |
| --- | --- |
| ![ClientFlow login on desktop](docs/screenshots/clientflow-login-desktop.png) | ![ClientFlow login on mobile](docs/screenshots/clientflow-login-mobile.png) |

The current application uses a single-owner workspace. Supabase RLS and AAL2 enforce access; route visibility is not an authorization boundary. Only synthetic records and files are permitted for development acceptance.

## Local development

Requirements: Node.js 22 and npm. From `apps/web`:

```powershell
npm ci
npm run dev -- --host 127.0.0.1
```

Copy variable names from `.env.example` into the ignored local environment file used by the app. Use only the Supabase publishable key; never put a service-role or secret key in frontend configuration.

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

Authenticated API and Playwright suites require the approved synthetic development configuration. See [TEST_STRATEGY.md](docs/TEST_STRATEGY.md) before running them. Do not install Docker for this project unless the owner changes that restriction.

## Architecture and security

See [architecture](docs/ARCHITECTURE.md), [requirements](docs/REQUIREMENTS.md), [security](SECURITY.md), [database design](docs/DATABASE_DESIGN.md), and [backup/recovery](docs/BACKUP_RECOVERY.md). The existing development Supabase project is `archiveflow-dev`; migrations, Storage, auth accounts, and deployed function identifiers are preserved for compatibility.

See the internal [contribution guide](CONTRIBUTING.md), [security policy](SECURITY.md), [CI configuration](docs/CI.md), [backup and recovery plan](docs/BACKUP_RECOVERY.md), and [private GitHub backup workflow](docs/GITHUB_PUBLICATION.md).

## Release and publication

The project remains private. The owner-created repository is [iggavrilov/clientflow-crm](https://github.com/iggavrilov/clientflow-crm). Package version `0.6.0-alpha` is internal project metadata; no public release or tag is planned. No open-source license is applied.

## License

This private repository does not grant a public license to reuse, modify, or redistribute its source. The earlier MIT draft and dependency review are suspended and retained only as historical preparation records.
