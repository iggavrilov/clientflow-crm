# ClientFlow CRM Requirements — Current Scope

## Scope

ClientFlow is a client-centric CRM for service-based businesses, with archival research and document services as its first real-world use case. The current implementation provides owner-scoped, AAL2-protected client, incoming-request, case, document, and financial workflows in the Russian interface. Database authorization remains authoritative; browser route visibility is not a security boundary. Use only synthetic data during development and target `archiveflow-dev` for any later approved integration test. Earlier phase sections below are preserved as dated acceptance history; current Phase 06.2 status is in `TEST_STRATEGY.md`.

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

## Phase 03 migration status

`apps/web/supabase/migrations/202612190001_phase03_clients_inquiries.sql` was additive and was subsequently approved and applied to `archiveflow-dev`. The Phase 03.1 record below supersedes the original local-draft status.

### Phase 03.1 status update (2026-12-19)

The owner approved this single migration for `archiveflow-dev`; it was applied and its catalog state and synthetic PostgREST security/workflow checks passed. Migration history is up to date. Authenticated browser lifecycle/accessibility/responsive acceptance passed for Phase 03.1 using approved synthetic accounts. pgTAP, owner-specific MFA/recovery, and production readiness remain outstanding. See `TEST_STRATEGY.md` for evidence and retained synthetic fixtures.

## Phase 04: client-centric case management

### Client identity and profile

- Keep the existing stable `CL-######` reference and owner-scoped client record.
- Store the client's original-script first and last name and patronymic, separate Latin first and last name, birth date with precision, birth place, nationality, residence country/city/address, and alternative or historical spellings with an explicit confirmation state.
- Use generated initials only for the client avatar. Do not store a client image in this phase.
- Preserve multiple typed contacts, labels, one primary contact, normalization, duplicate candidate review, and safe external communication links.
- Keep status distinct from case state. Preserve referral, preferred channel, and last-contact fields for compatibility, but remove them from the main client workspace form and summary.
- Allow archive and restore while preserving the pre-archive prospect/active status; do not offer permanent deletion.

### Client workspace, case progress, and services

- Make Dashboard, Clients, and Settings/directories the primary navigation. Existing incoming requests remain reachable from client records and their existing route rather than as a top-level navigation item.
- Give each client a direct-link workspace with Overview, Services and Documents, Files, Finance, Family Tree, and History tabs.
- Implement Overview, Services and Documents, and History against Supabase records. Files, Finance, and Family Tree are planned surfaces only; they have no upload, payment, ledger, or family-chart controls.
- Initialize a per-client snapshot from a citizenship, archival research, or document request workflow. Stages can be pending, in progress, completed, skipped, or not applicable. Progress counts completed applicable stages and is not a duration estimate.
- Keep stage history append-only. Workflow label/order changes affect new cases; a client's workflow choice is fixed after its stage snapshot is initialized.
- Store service items directly under a client with generated/editable hierarchical references, optional service/institution/person/application links, dates, status, comments, priority, and follow-up. Archive and restore items; do not delete them.
- Keep institutions, service catalog, and per-owner stage definitions configurable. Deactivate entries rather than remove historical references. Do not seed unverified institution contacts.
- Generate the user-facing append-only timeline from database triggers. Keep it separate from the security audit log and exclude form text from event metadata.
- Dashboard counts active clients/cases, unfinished and overdue services, services awaiting institution response, upcoming deadlines, and recently updated clients. Do not show fabricated order or financial figures.

### Phase 04 security and delivery gate

- Phase 04.1 migration set (`202612190002_phase04_client_workspace.sql`, `202612200001_phase04_restore_idempotency.sql`, and `202612200002_phase04_service_reference_format.sql`) is applied to `archiveflow-dev` after owner approval and preflight. Do not apply these migrations to production.
- Preserve RLS, composite ownership constraints, AAL2 gates, audit immutability, archive-only deletion, and service-role exclusion from frontend code.
- Phase 04 database/API tests are prepared but were not executed. UI-only Playwright covers the backend-disabled login screen, not the new authenticated workspace. pgTAP remains blocked because Docker is unavailable. See [Test strategy](TEST_STRATEGY.md#phase-04-local-implementation-status).
- The current local development result does not establish production readiness.
# Phase 05 — client financial management

The client workspace Finance tab provides service-level agreed fees and conditions, planned government fees, actual expenses, receipts/refunds, allocations, explicit conversion records, currency-separated summaries, immutable financial history, and a client statement with print and CSV export. Owner-authorized write RPCs require administrator AAL2. Currency choices are MDL, EUR, USD, RUB, and RON. The approved migrations are applied to archiveflow-dev only; see the Phase 05.1 acceptance record.

The system must distinguish planned, incurred, due, paid, refunded, allocated, unallocated, future conditional, and cancelled amounts. Service workflow completion must remain distinct from the service’s actual result; a success-conditioned fee is not due until an administrator records a successful outcome. A partial outcome requires an explicit owner decision and agreed amount. It must reject cross-owner relationships, over-allocation, currency-mismatched allocation, direct ledger mutation, audit/history tampering, and deleting finalized financial records. It must not perform bank integration, payment processing, automatic FX, tax accounting, or cloud receipt uploads.

Phase 05.1 status: the two approved additive migrations are applied to `archiveflow-dev` only. Synthetic API and finance browser acceptance passed with the limits listed in `TEST_STRATEGY.md`; pgTAP and owner-specific MFA/recovery checks remain outstanding. This development acceptance is not production approval. The owner has now approved Phase 06 local development; its remote migration/storage acceptance remains pending.

## Phase 06: private client documents

- Implement the client Files tab using private Supabase Storage and owner-scoped document metadata. Keep all reads and mutations behind administrator AAL2, Postgres RLS, and bucket-object RLS.
- Allow PDF, JPEG, and PNG files up to 25 MiB, store opaque object paths, retain original filename/category/size/SHA-256 metadata, and never create public URLs.
- Provide upload, authorized one-minute signed download, archive, loading/empty/error/success states, and a responsive accessible list. Archived files remain private and retained. Permanent deletion is not exposed.
- Validate extension and declared MIME in the client, then require server-side Storage metadata consistency, actual PDF/JPEG/PNG signature, size limit, and SHA-256 before marking a document available. These checks do not detect malware; runtime limits, scanning strategy, retention and incident response remain production gates, so real sensitive files remain prohibited.
- Record document lifecycle and download authorization in the protected audit log without filename, object path, checksum, or document contents in audit metadata.
- Keep migration `202612200005_phase06_private_documents.sql` local until its exact remote target, bucket/policy inventory, conflicts, dry run, and security review are verified and separately approved.

## Phase 06 expanded UI implementation (local only)

The Files tab now supports multi-selection and drag/drop, upload progress, retry, descriptive metadata, fixed/custom categories, text search, category/status filtering, sorting, archive/restore, preview/download/print, client avatar assignment and links to service, expense and payment rows. The client header displays an optional private photo preview. Migrations, policies and Edge validation remain local and are not live accepted. See `DATABASE_DESIGN.md` and the final Phase 06 section in this file for scope limits.

The capacity meter compares the selected client's known file metadata size with a configured 1 GiB budget and warns at 70/85/95%. It does not query provider-wide Storage usage. Archived documents are retained by policy. There is no document version replacement/history flow yet; direct service/finance detail file lists are also partial. These remain Phase 06 acceptance gaps.

## Phase 06.1 development acceptance status

Migration 005 is applied to `archiveflow-dev` only. Catalog configuration checks passed, but synthetic runtime tests found a reservation ID/path mismatch that prevents uploads from finalizing. Corrective local migration 006 is pending separate approval; Phase 06 is not accepted. Service, expense and payment detail attachment controls and an owner-wide metadata estimate are implemented locally. The estimate is not provider quota truth. PNG/JPEG header dimensions are bounded client/server-side, while malware scanning remains unimplemented. See `TEST_STRATEGY.md` for exact status and outstanding acceptance matrix.

### Phase 06.1 acceptance status (2026-12-21)

Private document storage protections are present in the applied database state, including AAL2/admin Storage policy checks and a 25 MiB limit. Positive file validation and lifecycle acceptance is incomplete: the deployed validator mismatches the installed Storage SDK metadata shape. A local adapter and unit test are in place; the deployment requires separate owner approval. File signature checks do not constitute malware scanning, which remains a production blocker.

### Phase 06.1 post-deployment acceptance (2026-12-21)

The validator metadata adapter is deployed with JWT verification enabled. Positive lifecycle validation remains unverified because Auth requests from the acceptance environment fail at network fetch. Maintain preview/download, file-format, invalid-input, concurrency, attachment, client-photo and maximum-size benchmark checks as open acceptance items.
