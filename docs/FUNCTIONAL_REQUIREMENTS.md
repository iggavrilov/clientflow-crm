# Functional requirements

## MVP candidate (subject to Phase 01 review)

- Owner authentication; private dashboard; client CRUD/archive/restore; quick add; normalized contacts; search/filter; duplicate candidates.
- Lead and order lifecycle with append-only status history and activity timeline.
- Institution directory; tasks and due-date views.
- Order documents with private storage, metadata, category, versions, and authorization checks.
- Expense/payment ledger, explicit currency and payer, exact balance calculations, and basic reports.
- Russian-first localization with English and Romanian catalogs; timezone-aware dates.
- Audit events for sensitive mutations; synthetic seed data only.

## Later scope

Website inquiry ingestion, advanced workflow templates, configurable currencies/rates, robust bulk import/export, advanced analytics, notification channels, storage extension, and full backup automation.

## Rules

- Client, lead, order, task, institution, file, expense, and payment IDs are opaque UUIDs; human-readable order numbers are unique per environment.
- A record may have no service/order yet. Deletion follows retention policy; operational records are normally archived.
- Status transitions append history; current status is a projection, not the only record.
- All money is stored as integer minor units with currency exponent, or exact database NUMERIC behind decimal-safe application code. FX rate is exact decimal with source/time.
- Signed file links are short-lived and generated only after server-side authorization; never persist or expose public object URLs.
- Search, pagination, filtering, and sorting execute server-side with bounded inputs.

## Core workflow

Inquiry → contact/consultation → preliminary research and information collection → quotation → confirmation → active order stages → delivery → closure. Declined, on-hold, and closed paths retain history. See [database design](DATABASE_DESIGN.md).
