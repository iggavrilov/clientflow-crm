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
| P0 | Client/contact/lead lifecycle | CRUD, duplicate review, history E2E (local UI/API implementation started; remote migration and behavioral acceptance pending) |
| P0 | Orders, stages, institution, tasks | deadline/state workflows E2E |
| P0 | Exact ledger calculations | currency/refund/rounding test matrix |
| P0 | Private file lifecycle | authorized download and bypass denial tests |
| P1 | Dashboard/reporting and localization | responsive, locale, accessibility evidence |
| P1 | Replace dashboard/navigation placeholders | live metrics, recent requests, tasks, new request action, search, identity/settings |
| P1 | Implement CRM section routes | clients, inquiries, orders, documents, finance, tasks, institutions, services, reports and backup modules |
| P1 | Encrypted export/restore | isolated restore drill and checksums |
| P2 | Synthetic public demo | independent env and isolation proof |
| P2 | Website intake Worker | abuse, idempotency, failure, rollback proof |

## Milestones

1. Phase 01 foundation.
2. Phase 02 application foundation; local runtime validation completed, authentication acceptance remains open.
3. Phase 02.3 local runtime validation (completed with documented E2E limitations).
4. Phase 02.4/02.7 reviewed schema application and database catalog security verification (completed for `archiveflow-dev`).
5. Phase 02.8 synthetic authentication and API security acceptance completed; pgTAP remains blocked by unavailable Docker, and owner-account current AAL2/recovery remain unverified.
6. Phase 03 clients and incoming requests (owner-approved and locally implemented; awaiting remote migration approval and authenticated acceptance). Orders and financial ledger remain future work.
7. Phase 04 private document, tasks, reports, localization, accessibility and security hardening.
8. Phase 05 demo isolation and recovery drills; production readiness decision.
9. Separate approved integration project for website intake.

Future scope includes configurable workflows/currencies, advanced reporting, optional R2, notification automation, import/export, and website ingestion. Dependencies between milestones remain subject to architecture spike and cost review.

## Phase 03 progress (2026-12-19)

- Client management and incoming-request routes are implemented locally with live Supabase data calls, duplicate review, archive/restore, request history/conversion, and supported dashboard metrics.
- Additive migration `202612190001_phase03_clients_inquiries.sql` is prepared but unapplied. Applying it to `archiveflow-dev` requires separate owner approval. Until then, remote schema compatibility and authenticated API acceptance are blocked.
- Local typecheck, lint, unit tests, UI-only Playwright, and production build were run; see `TEST_STRATEGY.md` for results. Bundle-size warning and pgTAP/Docker blocker remain.
- Phase 04 has not started and requires explicit owner approval.
