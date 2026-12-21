# Changelog

Internal development record only. This changelog is not a public release announcement.

## 0.6.0-alpha — internal development baseline (unreleased)

### Added

- Client-centric workspace with client records, contacts, inquiries, cases, services, follow-up, and status history.
- Private document workspace for supported PDF, JPEG, and PNG files, including client photos and service/finance associations.
- Client-centered finance records for fees, expenses, payments, allocations, and currency-separated summaries.
- Russian-language interface and responsive desktop/mobile layouts.
- Supabase RLS/AAL2 access controls and automated API, unit, browser, and accessibility coverage for documented scenarios.

### Known limitations

- This is development-accepted alpha software; production readiness is not approved.
- Malware detection/unsafe-PDF strategy, independent backups and restore drills, operational retention/cleanup, provider storage monitoring, incident/privacy review, owner-specific MFA/recovery, and pgTAP remain outstanding.
- No public release or repository publication is planned. The ClientFlow name is retained for private project use; public naming research and MIT license preparation are suspended.
- Authenticated browser/API checks require configured synthetic test accounts and must never use customer records.
