# Internal contribution guide

This guide is for approved collaborators on the private ClientFlow CRM project. It is not a public contribution invitation. The workspace is development-stage software; check the roadmap and private issue tracker before proposing a change.

## Development setup

- Use Node.js 22 and npm from `apps/web`.
- Copy the safe variable names from `apps/web/.env.example` when you need a backend-disabled local run. Never add service-role, secret, customer, or test-account values to source control.
- Use synthetic data only. Do not connect public CI to the private `archiveflow-dev` project.
- Docker is not required for the local checks and must not be installed for this project without owner approval.

## Before proposing a change

```powershell
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

GitHub Actions runs in the private repository without Supabase credentials. Authenticated suites require separately approved synthetic configuration and must never use a customer or personal administrator account.

## Change guidelines

- Keep source, tests, and technical documentation in English; the product UI defaults to Russian.
- Preserve RLS, AAL2, owner isolation, audit integrity, and archive-only document retention.
- Use exact decimal or integer minor-unit arithmetic for money.
- Do not edit applied migrations. Prepare a new reviewed migration and obtain explicit owner approval before any remote apply.
- Add or update tests and docs for behavior changes. Describe actual test results; don't claim skipped checks passed.
- Keep credentials, personal information, private documents, screenshots with non-synthetic data, build outputs, and local environment files out of commits.
