# Database design

Use Postgres UUID primary keys, `timestamptz` in UTC, explicit currency codes, foreign keys, check constraints, and indexes for common owner-scoped search/filter paths. Enable RLS on every exposed table. Prefer soft archive for business records; immutable history/audit rows are append-only.

```mermaid
erDiagram
  CLIENT ||--o{ CONTACT_METHOD : has
  CLIENT ||--o{ LEAD : receives
  CLIENT ||--o{ ORDER : owns
  CLIENT ||--o{ ACTIVITY : records
  LEAD ||--o{ LEAD_STATUS_HISTORY : transitions
  ORDER ||--o{ ORDER_STAGE : contains
  ORDER ||--o{ DOCUMENT : attaches
  CLIENT ||--o{ DOCUMENT : attaches
  ORDER ||--o{ PAYMENT : receives
  ORDER ||--o{ EXPENSE : incurs
  ORDER }o--|| INSTITUTION : submitted_to
  ORDER ||--o{ ACTIVITY : records
  CLIENT ||--o{ TASK : schedules
  ORDER ||--o{ TASK : schedules
  PAYMENT ||--o{ DOCUMENT : evidence
  EXPENSE ||--o{ DOCUMENT : evidence
```

## Proposed entities

- `clients`: client number, names, normalized searchable name, country/city, language, source/referral, first/last contact, next follow-up, status, inquiry summary, internal notes, archived/deleted timestamps.
- `contact_methods`: client FK, kind, value, normalized value, label, preferred/primary flags, verification time.
- `leads`: client FK nullable for first capture, source, inquiry, current status, assigned owner, created/closed timestamps. `lead_status_history`: old/new status, actor, time, reason.
- `orders`: unique order number, client FK, service type/custom label, document and subject descriptions, institution FK, application ref, submission/expected/actual dates, status, pricing model, agreed amount/currency, notes.
- `order_stages`: order FK, stage key/label, sequence, status, dates, notes. `activities`: actor, entity type/id, event, timestamp, redacted JSON payload.
- `institutions`: type, name, contact channels, website, address, hours, services, notes, archive flag.
- `documents`: storage key (never public URL), client/order/payment/expense associations, category, original filename, media type, size, checksum, status, version, description, uploaded/deleted timestamps.
- `payments`: order FK, direction/type including advance/partial/final/refund, amount minor units, currency, date, recipient, method, reference, payer, exchange-rate snapshot, evidence link.
- `expenses`: order FK, category, amount/currency, payer (business/customer), paid status/date, vendor, FX snapshot.
- `exchange_rates`: base/quote currency, exact rate, effective timestamp, source.
- `tasks`: linked client/order, type, due time, status, reminder metadata, completion timestamp.
- `audit_events`: actor, action, target, timestamp, request correlation ID, carefully redacted before/after metadata.

Enforce currency exponent and amount bounds, valid enums, unique human order numbers, tenant/environment separation, and coherent document ownership. Derive balances from ledger entries in a transaction-safe service; record refunds as new entries. Avoid copying privileged secrets to rows. Exact schema and indexes follow in Phase 02 migration review.
