# ClientFlow CRM

**Clients. Services. Documents. Finance.**

Client-centric CRM for managing clients, cases, services, documents, and finances. Built with React, TypeScript, Supabase, and Playwright. Open-source publication is planned after a license and name clearance are selected.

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

See [contributing](CONTRIBUTING.md), [dependency license review](docs/DEPENDENCY_LICENSE_REVIEW.md), and the [draft MIT license](docs/LICENSE_DRAFT_MIT.md). The MIT text is not effective until the copyright holder approves it and it is installed as `LICENSE`.

## Release and publication

The prepared package identity is `clientflow-web` at version `0.6.0-alpha`. The owner-created GitHub backup repository is [iggavrilov/clientflow-crm](https://github.com/iggavrilov/clientflow-crm); the first project push is pending a private-visibility check and safe reconciliation with GitHub's initial README commit. This repository is a private backup target, not a public release. A public release still requires license selection and name clearance as described in [GitHub publication readiness](docs/GITHUB_PUBLICATION.md).

## License

No license has been selected. Until a license is added, users should not assume permission to reuse, modify, or redistribute this source.
