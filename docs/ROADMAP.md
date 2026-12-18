# Roadmap

## MVP scope

Owner-only CRM with clients/contacts, lead history, orders/stages, institution directory, tasks, private document metadata/storage, payments/expenses with exact arithmetic, basic dashboard, Russian/English/Romanian foundation, audit, access controls, and backup/export workflow.

## Prioritized backlog

| Priority | Item | Exit evidence |
|---|---|---|
| P0 | Cloudflare/Next compatibility spike and hosting decision | representative feature matrix and local/preview build |
| P0 | Postgres schema, RLS threat model, environment isolation | reviewed migrations and deny tests |
| P0 | Auth/session and owner provisioning | MFA and unauthorized access tests |
| P0 | Client/contact/lead lifecycle | CRUD, duplicate review, history E2E |
| P0 | Orders, stages, institution, tasks | deadline/state workflows E2E |
| P0 | Exact ledger calculations | currency/refund/rounding test matrix |
| P0 | Private file lifecycle | authorized download and bypass denial tests |
| P1 | Dashboard/reporting and localization | responsive, locale, accessibility evidence |
| P1 | Encrypted export/restore | isolated restore drill and checksums |
| P2 | Synthetic public demo | independent env and isolation proof |
| P2 | Website intake Worker | abuse, idempotency, failure, rollback proof |

## Milestones

1. Phase 01 foundation.
2. Phase 02 application foundation; partially accepted pending runtime validation.
3. Phase 02.1 resolve npm Arborist error, generate lockfile, and run install/build/lint/type/unit/E2E/workerd/RLS checks.
4. Phase 03 client/lead/order MVP and financial ledger (requires explicit approval).
5. Phase 04 private document, tasks, reports, localization, accessibility and security hardening.
6. Phase 05 demo isolation and recovery drills; production readiness decision.
7. Separate approved integration project for website intake.

Future scope includes configurable workflows/currencies, advanced reporting, optional R2, notification automation, import/export, and website ingestion. Dependencies between milestones remain subject to architecture spike and cost review.
