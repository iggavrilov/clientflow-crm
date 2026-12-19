# Phase 03 Requirements: Clients and Incoming Requests

## Scope

Implement owner-scoped, AAL2-protected client and incoming-request workflows in the Russian CRM interface. Database authorization remains authoritative; browser route visibility is not a security boundary. Use only synthetic data during development and target `archiveflow-dev` for any later approved integration test.

## Clients

- Assign each client a stable human-readable reference (`CL-000001` format).
- Store first name, last name, patronymic, optional Latin-script name, residence country/city, preferred language/channel, referral source/details, status, contact dates, next follow-up, engagement purpose, and private notes.
- Support multiple typed contacts (phone, email, WhatsApp, Telegram, Viber, Facebook Messenger, other), one primary contact, labels, safe channel links, and additional contact methods.
- Support creation, detail, edit, search, status filter, sorting, pagination, archive and restore. Permanent delete remains prohibited.
- Normalize email/phone/messenger handles for duplicate candidate detection. Show matches for human review; never merge automatically. Shared numbers may be intentional.
- Keep future order, document, finance, and activity sections attachable to the client detail route.

## Incoming requests

- Register requests against an existing non-archived client or atomically create a new client and request.
- Record source, request purpose/description, free initial assessment, internal notes, status, and follow-up date.
- Preserve automatic append-only status history.
- Convert an eligible request into an active client engagement transactionally; full Orders functionality is out of scope.
- Keep a future website intake adapter possible. Do not change the current public website or Formspree settings.

## User experience and acceptance

- Russian UI; English source, technical docs, and test descriptions.
- Responsive layouts, labeled controls, keyboard focus, loading/empty/error/success states, and duplicate warnings.
- Use live Supabase reads/writes for the implemented features. Keep placeholders only for unimplemented modules.
- Verify forms, normalization, duplicate candidate handling, archive, ownership/AAL2 denial, reference generation, request history, conversion, and dashboard summary.

## Phase 03 database draft

`apps/web/supabase/migrations/202612190001_phase03_clients_inquiries.sql` is prepared locally. It is additive, transactional when applied through the Supabase migration runner, and has **not** been applied to `archiveflow-dev`. The new UI features requiring its columns/RPCs are therefore not ready for remote acceptance until the owner separately approves and applies this migration.

### Phase 03.1 status update (2026-12-19)

The owner subsequently approved this single migration for `archiveflow-dev`; it has been applied and its catalog state and synthetic PostgREST security/workflow checks passed. The migration history is up to date. The preceding “prepared locally” statement records the earlier Phase 03 implementation state and is superseded for current status by this acceptance note. Authenticated browser lifecycle/accessibility/responsive acceptance remains blocked by browser-side Auth health/configuration. pgTAP, owner-specific MFA/recovery, and production readiness remain outstanding. See `TEST_STRATEGY.md` for evidence and retained synthetic fixtures.
