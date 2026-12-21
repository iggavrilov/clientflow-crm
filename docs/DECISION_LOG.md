# Decision log

## 2026-12-18 — Phase 01 baseline

- **Proposed:** strict TypeScript, Next.js App Router/React, Tailwind, selective shadcn/ui; Postgres/Supabase; private object storage; Playwright/Vitest/axe-core; ESLint/Prettier; GitHub Actions.
- **Decision status:** provisional pending Phase 02 compatibility and cost proof. Do not freeze exact package versions or activate services yet.
- **Cloudflare:** vinext is Cloudflare's current recommendation for new Next.js Workers apps but is beta; OpenNext is established and supports Next 15/16. Proof representative app features before choosing. Static Pages means static export trade-offs.
- **Supabase:** candidate for ease and standard Postgres portability. Free tier limits and inactivity pause/no automatic backups make it unsuitable as an unqualified durable production promise.
- **Money:** integer minor units or exact decimal only; no floating point.
- **Isolation:** production and demo use independent projects, storage, credentials and backups.
- **Consequences:** no cloud account, GitHub remote, domain, deployment, or external service was created. Revisit all current pricing and framework support at implementation time.

## 2026-12-18 — Phase 02 framework choice

- **Selected candidate:** React + Vite + TypeScript SPA using Cloudflare's official Vite plugin / Workers Static Assets and Supabase Auth/Postgres with RLS. CRM has no SEO requirement.
- **Rejected for now:** Next.js + vinext (beta) and Next.js + OpenNext (unneeded SSR adapter complexity). Revisit with a concrete server-rendering requirement.
- **Security:** Supabase RLS is authoritative; client-side allowlist and routes are only UX gates. No demo bypass. Do not configure production until server-side policies and MFA are operational.
- **Status:** install and runtime verification are blocked by npm DNS failure; Docker and Supabase CLI are absent, so local migration/RLS tests remain blocked.

## 2026-12-18 — Phase 02.1 environment recovery

- **Environment:** Node 22.21.1, npm 10.9.4, Git 2.52.0; standard registry configured; npm proxy settings null. Sandbox DNS reports Access denied and sandboxed npm had ENOTFOUND. Escalated registry metadata requests succeeded.
- **Install failure refined:** escalated npm install fetched package metadata, then npm 10 Arborist crashed with `Cannot read properties of null (reading 'edgesOut')` while resolving Vitest optional peers. npm 11 attempt and omit-optional lockfile retry did not complete. No peer-dependency bypass used.
- **Engine compatibility:** Cloudflare plugin 1.16 peer range is Vite ^6.1 || ^7 and Wrangler ^4.52; selected ranges satisfy it. Vite 7 requires Node ^20.19 or >=22.12, satisfied by local Node 22.21.1.
- **Result:** no lockfile or installed dependencies. Build, lint, tests, app startup, and workerd checks remain blocked. No cloud, paid service, or system software was installed.

## 2026-12-18 — Phase 02.3 validation

- Owner completed npm install: 348 packages installed, 349 audited, zero vulnerabilities; lockfile present. Pending `esbuild`/`workerd` install scripts were not approved. Preserve both dependency tree and lockfile.
- Local typecheck, lint, Vitest and production build pass. Official Playwright Chromium was downloaded to an ignored workspace-local browser cache because each sandbox run uses a separate user-profile cache.
- Cloudflare Vite app starts locally; optional `Request.cf` fetch falls back because workers.cloudflare.com DNS is unavailable. No cloud deployment.
- Accessibility test found three low-contrast text colors; colors were darkened. External Google Fonts were removed after browser console errors showed unresolved external requests.
- Expanded E2E runner did not provide a final summary after capturing screenshot; only the earlier one-test login/axe run is confirmed PASS. Supabase/RLS tests remain blocked by no local Docker/CLI environment and no approved cloud project.

## 2026-12-18 — Phase 02.4 Supabase security gate

- **Authorized environment:** only owner-provisioned `archiveflow-dev` Free, West EU (Ireland); local config uses supplied publishable key in ignored `.env.local`, no service key.
- **Authorization:** removed frontend email allowlist as an access decision. Client checks its own profile only after Auth AAL2; RLS `is_admin()` independently enforces admin profile and `aal2`.
- **Provisioning:** migration creates non-admin profiles on Auth user creation. Owner must create the owner account in Dashboard then explicitly promote its profile in SQL Editor. Public signup must be disabled in settings.
- **Status at the initial connectivity check:** migration reviewed but not applied. Initial read-only requests returned `401 Invalid API key`; the owner later confirmed the correct publishable key and Auth health HTTP 200. Signup restriction, redirect URL configuration, and existing object inventory remain to be verified before migration.

## 2026-12-18 — Phase 02.4.1 database security hardening

- **Scope:** replace the existing unapplied core migration, add pgTAP and PostgREST security suites, and update security/database/test guidance. No production deployment, new project, service-role frontend use, or customer data.
- **Controls:** composite owner foreign keys, AAL2 restrictive RLS gates, minimal explicit Data API grants, guarded administrator promotion, Auth profile backfill/case-insensitive email uniqueness, automatic timestamps/status history, trigger-generated append-only audit events, and archive-only clients.
- **Status:** migration is still unapplied. Owner confirmed Data API and MFA configuration, but signup restrictions, URL configuration, and existing object inventory were not confirmed. Typecheck, lint, unit tests, and production build completed; database/API suites require a disposable synthetic Supabase database and remain not run.

## 2026-12-19 — Phase 02.6 Supabase CLI preparation

- **CLI:** Node.js 22.21.1, npm/npx 10.9.4; owner-approved `supabase@3.7.0` installed as an exact local dev dependency. `npx supabase --version` and CLI help confirm v3 remote/dry-run flags. No global install.
- **Network/target:** restricted-shell DNS initially failed for the npm registry and Supabase host. Approved HTTPS operations succeeded; Auth health returned HTTP 200 and Auth settings returned `disable_signup=true`. The local publishable config's project reference matches `eoqmuzqqjwxdnhyewaba`; no key value is recorded. No DNS changes.
- **Settings/config:** owner confirmed Dashboard Auth and URL configuration. Local CLI config keeps email provider enabled and local signup disabled. Required local redirect is `http://127.0.0.1:5173`.
- **Status:** CLI login/link target verified as `eoqmuzqqjwxdnhyewaba`. Read-only migration history shows `202612180001` unapplied; dry run lists exactly `202612180001_core_auth.sql`. Read-only object inventory returned no public objects; anon/authenticated retain public-schema USAGE only. The CLI labels the project environment `production`, so owner should confirm that this label corresponds to the intended `archiveflow-dev` before a future apply. Docker is unavailable and will not be installed in this phase. pgTAP requires a local stack; API security tests do not require Docker but require an applied migration and synthetic credentials. No migration was applied or administrator created.

## 2026-12-19 — Phase 02.7 development migration

- **Authorization:** owner explicitly confirmed `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`) is the intended development target despite the CLI environment label `production`, and approved the single reviewed migration.
- **Migration:** `202612180001_core_auth.sql` was integrity-checked, was the only pending migration in the immediate pre-apply dry run, and applied successfully through the CLI migration runner. Post-apply history matches local and remote; dry run is up to date.
- **Verification:** seven expected public tables have RLS, ownership composite FKs and AAL2 policies are present, SECURITY DEFINER configuration and effective API grants match design, timestamp/status/audit/archive triggers exist. Auth health is HTTP 200, public signup is disabled, and anonymous `clients` API read returns HTTP 401.
- **Pending owner actions:** owner account/profile creation, owner UUID/email confirmation, administrator promotion authorization, and TOTP enrollment. None were performed by this session. API tests needing synthetic authenticated identities remain blocked; pgTAP remains blocked because Docker is unavailable. No production deployment or Phase 03 work.

## 2026-12-19 — Phase 02.8 authentication acceptance

- **Owner-confirmed:** Auth account/profile provisioned, admin promotion succeeded, and owner signed in and viewed the CRM workspace. No owner credentials/session were accessed. MFA enrollment/current AAL2 status still requires independent confirmation.
- **Application:** source gates CRM routes on AAL2 plus admin profile. Dashboard date/greeting were confirmed hardcoded and changed to derive from `Europe/Chisinau` date/hour.
- **Validation:** typecheck, lint, unit tests (6), production build and UI-only Playwright/axe test pass. The default Cloudflare plugin Playwright startup timed out; UI suite uses Vite without Wrangler and makes no live Auth claims. Authenticated API suite awaits approval for synthetic remote identities and fixtures. pgTAP remains blocked without Docker.
- **Scope:** no production deployment, no Docker, no remote test accounts/data, and no Phase 03 implementation. Phase 03 requires explicit owner approval.

## 2026-12-19 — Phase 02.8 synthetic security acceptance

- **Authorization:** owner approved promotion of only synthetic `qa-admin-b`, TOTP setup for both synthetic administrators, and synthetic API fixtures in `archiveflow-dev`. SQL verified the profile UUID/email match and changed only the approved synthetic `is_admin` flag. Both synthetic admins reached AAL2 through verified TOTP challenges; their test sessions were revoked.
- **API behavior:** live PostgREST suite passed for anonymous/non-admin/AAL1 denial, AAL2 admin access, independent admin isolation, cross-owner CRUD/FK denial, no self-promotion, generated/protected audit, automatic lead history/timestamps, and archive/delete restrictions. No grants or policies were changed.
- **Browser behavior:** live Playwright auth/MFA/session/logout/protected-route test passed, and axe returned zero violations after fixing contrast and the search control's accessible name.
- **Data handling:** all test rows are synthetic and retained; their UUID inventory is in `TEST_STRATEGY.md`. Client delete is guarded and audit/history are append-only, so no cleanup bypass was used. Local test credentials/MFA seeds remain only in ignored configuration.
- **Limitations:** pgTAP not run because Docker is unavailable. Owner account AAL2 and password recovery email delivery remain unverified. The production build succeeds with a large-bundle warning.
- **Phase 03:** security acceptance supports readiness review but does not authorize implementation. Phase 03 remains not started pending explicit owner approval.

## 2026-12-19 — Phase 03 clients and incoming requests

- **Authorization:** owner explicitly approved local Phase 03 development. Existing RLS, AAL2, owner isolation, audit controls, and synthetic-only policy remain mandatory; no remote migration was approved or applied in this work.
- **Implementation:** reused `clients`, `client_contacts`, `leads`, and status history. Prepared an additive migration for references, searchable fields, contact normalization, follow-up/assessment fields, and atomic security-invoker RPCs for creation and conversion. Built Russian client and incoming-request routes plus dashboard counts/recent requests.
- **Validation:** local TypeScript, ESLint, unit tests, build, and UI-only Playwright run. UI Playwright teardown was fixed by managing Vite lifecycle from the test worker; it now exits with a final result. Production bundle warning remains under investigation. New-schema API tests, pgTAP, and authenticated feature E2E remain gated or blocked because the migration is unapplied/Docker unavailable.
- **Next gate:** owner approval is required before the Phase 03 migration is applied to `archiveflow-dev`. Do not proceed to Phase 04 without separate explicit approval.

## 2026-12-19 — Phase 03.1 migration and functional acceptance

- **Authorization/target:** owner conditionally approved only `202612190001_phase03_clients_inquiries.sql` on `archiveflow-dev` / `eoqmuzqqjwxdnhyewaba`. The CLI target was explicitly reverified despite its `production` label, which the owner had confirmed as the intended development project.
- **Preflight/application:** exact local migration integrity was recorded (SHA-256 `45D069B78B79DB99B58CD9C7AF0403CC7E55A0E57573AF63559B26CE291DF509`). Migration history and read-only dry run showed exactly one approved migration pending; schema, grants, RPCs, RLS, constraints and trigger configuration were reviewed. The migration runner applied it; no other migration, seed or role change was applied. Local/remote history matches and dry run is up to date.
- **Security/behavior:** post-migration catalog checks and the synthetic PostgREST regression passed. Two synthetic administrators remained administrators and the synthetic non-admin remained non-admin. No RLS policy or Data API grant was broadened; no personal account was modified.
- **Regression:** TypeScript, lint, 10 unit tests, production build, UI-only Playwright, authenticated synthetic API suite, and network-enabled authenticated browser Playwright passed. Browser acceptance covered TOTP/AAL2, client/request lifecycle, axe checks, 360/390/768/1024/1440 px, session persistence, logout, and protected-route denial. Responsive defects found during intermediate attempts were corrected and the final full run passed. The earlier restricted-network Auth-unavailable result is superseded. One API rerun timed out under transient remote latency; a complete rerun passed with adjusted timeout.
- **Outstanding:** pgTAP remains not run because Docker is unavailable and prohibited. Owner-specific MFA/recovery and production security acceptance remain outstanding. At that Phase 03.1 checkpoint, Phase 04 had not started; the owner later authorized Phase 04 local development. Remote Phase 04 migration application still requires Phase 04.1 approval.

## 2026-12-20 — Phase 04 client-centric case workspace

- **Product structure:** each client is the work hub. Primary navigation is Dashboard, Clients, and Settings/directories. Incoming requests stay implemented and reachable from client records, but are not a primary nav item. A client route has Overview, Services and Documents, Files, Finance, Family Tree, and History tabs.
- **Case records:** keep `clients`, contacts, leads, and existing Phase 02/03 security. Additive Phase 04 tables hold owner-scoped per-client stage snapshots/history, client service items/status history, institutions, service catalog, and a user-facing timeline. Workflow selection is fixed after stage initialization; definitions are snapshotted so later directory edits do not rewrite cases.
- **Security:** explicit authenticated grants plus owner/AAL2 RLS apply to new business tables. Append-only history/timeline is database-generated. Service items and referenced directories are archived/deactivated, not deleted. Security audit metadata includes controlled identifiers/status/categories and no service/client form text.
- **Scope boundary:** Files, Finance, and Family Tree are labeled planned and contain no operational controls. No file storage, payment ledger, family chart, public website integration, or production deployment is included.
- **Migration gate:** `202612190002_phase04_client_workspace.sql` remains local and unapplied to `archiveflow-dev`. Remote application and schema-dependent live API/Playwright acceptance require a separate explicit Phase 04.1 approval. The migration's CLI transaction behavior is documented; no `CREATE INDEX CONCURRENTLY` or external side effect is included.
- **Current validation:** TypeScript, lint, unit tests (12), production build, and backend-disabled UI Playwright pass. pgTAP is blocked by unavailable Docker; remote API and authenticated workspace tests are not run before the schema gate. A default Wrangler log-path permission warning remains in the production build output.

## 2026-12-20 — Phase 04.1 archive/restore correction

- The owner approved the checksum-verified client workspace migration for `archiveflow-dev`; remote inventory showed no object conflicts, and the migration applied successfully with owner-scoped AAL2 policies and explicit grants.
- Live synthetic API testing showed that client restoration re-runs case-stage initialization and conflicts with preserved unique stage snapshots. Existing workflow progress must remain unchanged on restore.
- A follow-up migration makes initialization idempotent with `ON CONFLICT (client_id, workflow_key, stage_key) DO NOTHING`. Keep it unapplied until the owner explicitly approves this second remote migration. Do not bypass policy or delete the retained archived synthetic fixture.
- The authenticated API suites use shared synthetic MFA accounts. Run API test files sequentially to avoid concurrent session/challenge interference. The existing Phase 02/03 suite passed when isolated.
- Phase 05 remains gated on archive/restore correction and remaining Phase 04 acceptance evidence.
## 2026-12-20 — Phase 04.1 service reference acceptance

- The deployed service item RPC allocates a child reference as `3.0.1` under root `3.0`, while the approved acceptance format calls for sibling references `3.1`, `3.2`. Preserve existing references and change only future allocation/validation.
- A dedicated migration `202612200002_phase04_service_reference_format.sql` implements that correction while retaining the security-invoker RPC, owner/AAL2 checks, advisory lock, fixed search path, and authenticated-only execute privilege. It is prepared locally and must not be applied until the owner separately approves it.
- The assertion for the new format is not considered passed until it runs against the corrected remote schema. Phase 05 remains gated.

### Applied and verified (2026-12-20)

- The owner explicitly approved migration `202612200002_phase04_service_reference_format.sql` for `archiveflow-dev` / `eoqmuzqqjwxdnhyewaba`. Preflight verified its SHA-256 `EA13EB222A4DB7AC19EAE8590FF203B8DD9D95C96BAA263D15A7BBC98CD06165`, exact target, sole pending status, and dry-run output before application.
- The migration applied successfully. Remote and local histories match and the post-apply dry run reports up to date. Read-only catalog review confirmed all eight Phase 04 tables have RLS and two policies each, no anonymous table grants, no authenticated delete/truncate grants, and the service-item RPC remains security-invoker, postgres-owned, fixed-search-path, and executable only by authenticated users. Administrator counts remained 3/1.
- Synthetic API/security regression passed (2 files/2 tests); authenticated Playwright passed (1 test). Phase 05 remains gated; pgTAP, owner MFA/recovery, and production acceptance remain outstanding.
# 2026-12-20 — Phase 05 financial ledger

- Keep finances in each client workspace. Extend the existing service-item and client rows additively, and store expenses, obligations, immutable receipt/refund records, current allocations plus append-only allocation events, adjustments, history, and conversion snapshots in dedicated owner-scoped tables.
- Use PostgreSQL `numeric(18,2)` and integer BigInt minor units in TypeScript. Preserve each transaction's original currency. Do not aggregate currencies without a manually recorded conversion; use half-up to two decimals only for explicit conversions.
- Treat an agreed service fee as due according to its stored condition: advance immediately, success only after a completed service, specified date when reached, and custom conditions only after an explicit status change. Never auto-charge a cancelled/unsuccessful case.
- Keep audit and financial history database-generated and append-only. Correct through adjustments, status events, allocation changes with reasons, and refunds. Refund only the unallocated portion until the corresponding allocation is released.
- Serialize allocation requests by locking the payment and obligation rows. Keep direct Data API writes disabled and use narrow authenticated RPC grants with admin/AAL2 checks.
- At the initial Phase 05 planning checkpoint, the additive migration was local and unapplied. This status was superseded by the final Phase 05.1 record below after owner-approved migration and acceptance work.

## 2026-12-20 — Phase 05 service financial outcome

- Keep workflow completion distinct from success. `completed` describes process status and must not alone make an after-success fee due.
- Require an explicit owner result among pending, successful, partial, no document found, official negative response, or cancelled/discontinued. Partial stays future until the owner records the agreed amount with an auditable adjustment and reasoned due decision. Government fees and reimbursements remain independent of the professional success fee.
- Do not reinterpret legacy completed service rows as successful. Preserve existing principal and payment history; gate legacy unallocated after-success obligations pending explicit outcome.
- At the initial outcome-design checkpoint, a separate correction was prepared outside migration discovery while CLI authentication was unavailable. This status was superseded by the approved application and verification recorded below.
- Refund confirmation must disclose allocated and refundable balances, require explicit user confirmation, and never silently release allocations. Database locking/over-refund behavior requires live synthetic acceptance.
- The first owner-approved Phase 05.1 push attempt failed transactionally at a conversion RPC CASE expression; this was then corrected and approved. Read-only inspection after failure confirmed rollback with zero Phase 05 financial objects. The corrected 003 and dependent 004 were later applied and verified as detailed in the final record below.

### Final Phase 05.1 decision and applied state (2026-12-20)

- Owner approved retrying corrected migration 003 with SHA-256 `5B88FFC389F8EC6F0CD2A7C6A6215B5203077770FFF742C02F87D168D796D179`; it applied successfully to archiveflow-dev after rollback of the first syntax-failing attempt. Migration 004 was applied only after 003 passed verification (SHA-256 `48A489B3BFCCB7D0B5664A39EFB5913345536CE824340F92EA04A72E6A33FAC3`).
- Post-migration catalog and synthetic API security checks passed without expanding table grants or weakening owner/AAL2 policies. Existing financial amounts were not rewritten as successful outcomes. Finance UI numeric reads now use text casts to avoid lossy JavaScript number conversion.
- Final live acceptance and explicit partial coverage are recorded in `TEST_STRATEGY.md`. pgTAP, owner-specific MFA/recovery, and production security acceptance remain outstanding. Phase 06 stays gated; this decision does not grant production readiness.

## 2026-12-20 — Phase 06 private document lifecycle

- Follow the next unimplemented P0 in the approved roadmap and implement the client Files tab using private Supabase Storage, owner-bound metadata, AAL2-gated database/storage policies, and short-lived signed downloads.
- Store opaque object keys and keep uploaded file metadata separate from audit metadata. Lifecycle events and download authorization are recorded without filename, path, checksum, or file contents. Archive records and objects rather than exposing permanent delete.
- Support only PDF/JPEG/PNG up to 25 MiB. Browser signature checks improve ordinary upload validation but can be bypassed by direct API callers. Server-side signature inspection and malware scanning are not implemented; do not use real sensitive files.
- Keep migration `202612200005_phase06_private_documents.sql` local pending bucket/policy inventory, dry-run, exact development target verification, and separate remote approval. No production deployment or remote storage/database mutation is authorized by this implementation checkpoint.

### Phase 06.1 preflight decision (2026-12-20)

- Local checksum, baseline commit, and clean tree were verified. CLI 3.7.0 confirmed 001–004 applied and exactly 005 pending on the owner-confirmed development project; read-only dry-run listed only 005.
- Remote read-only inventory found 25 public tables with RLS, no document objects, no Storage buckets/objects/policies, no name conflicts, and unchanged existing owner/AAL2 client and audit policies/function grants. No database or Storage mutation was performed.
- **NO-GO:** Keep 005 unapplied until finalization verifies actual object size/MIME against the metadata reservation and interrupted-upload recovery is defined. Browser-signature bypass and malware scanning remain production gates. A changed migration needs a new checksum and repeat preflight before any later application approval.

### Phase 06.2 private document validation and recovery (2026-12-20)

- Finalization is restricted to `service_role`; a Supabase Edge Function validates the requester's JWT, AAL2, current administrator profile, object ownership/path and client association before it inspects actual bytes and calls the finalizer. This keeps the service key out of frontend code while preventing direct authenticated RPC calls from promoting arbitrary objects to available.
- Enforce Storage metadata byte size and MIME equality plus actual PDF/JPEG/PNG signatures and server-computed SHA-256. These checks establish format consistency only; they do not detect malware.
- Make reservations idempotent by owner and request UUID. Keep object uploads non-upsert; retry the same request and validate an already stored object after transport failure. Expire reservations after 24 hours; permit supported Storage API removal only for failed incomplete objects after a one-hour grace period. Keep accepted documents archive-only and non-deletable through client APIs.
- The Edge Function buffers up to 25 MiB and uses WebCrypto; maximum-size runtime CPU/memory performance and upload/cleanup race need acceptance evidence. Keep real sensitive files prohibited and production readiness blocked pending malware strategy, retention, incident response, backups, and runtime validation.
- Remote preflight could not be repeated in this session because the linked Supabase CLI profile lacks an access token. The local migration checksum changed; no remote database, Storage, or deployment mutation occurred. Explicit owner approval remains required after successful preflight.

### Owner-verified Phase 06 migration history (2026-12-20)

- Owner reports local PowerShell confirmed all seven migrations through 202612200004 in both local and remote history, with Phase 05 migrations applied and exactly `202612200005_phase06_private_documents.sql` pending in a successful dry run. No remote changes occurred.
- Treat this as migration history/dry-run evidence only. It does not verify the contents/security of migration 005, the Edge Function runtime, Storage policies after application, or functional/security acceptance. No application approval was given.
- The agent CLI still returned `AccessTokenRequiredError`; a safe check found neither the process token variable nor the fallback token file in the agent-configured home. Credential content and OS keyring were not accessed. The owner PowerShell and agent command environment do not share an available CLI credential in this session. Do not create or copy another token solely for this report.

## Phase 06 implementation decisions (local only)

- Use the browser's native PDF viewer rather than adding a separate viewer dependency. Images use an in-app preview; temporary object URLs are revoked. This avoids CDN/service transmission and added bundle weight, but native viewer controls differ across browsers and do not sanitize documents.
- Upload multiple selections sequentially to avoid multiplying 25 MiB memory use. Progress is reported per current file. Retrying reuses the idempotent request ID only when filename, size and content type match. Server validation is still required before a document becomes available.
- Keep client photos in the same private document lifecycle and use an owner/client-bound avatar association. Avatar replacement/removal only changes the link; accepted files remain archive-only.
- Use explicit custom categories and soft-removable associations for services, expenses and payments. Do not expose direct table write privileges; metadata and associations are changed with guarded AAL2 RPCs.
- The storage meter is explicitly a per-client estimate, not authoritative project usage. Version history, detail-level direct links, actual project usage reconciliation, and malware scanning are unimplemented/production-gated.
- The revised 005 SHA-256 is `656F5FC7DC60801265B47BFBB1A0BDAA980C5C5BEF22319396B3135FB73038BF`. Do not apply or deploy it as part of local work; repeat read-only preflight and obtain separate approval first.

### Phase 06.1 acceptance finding and correction (2026-12-20)

- Migration 005 was approved and applied to `archiveflow-dev` only. Post-migration catalog checks passed for expected tables, RLS, constraints, Storage bucket/policies, and routine grants. These are configuration checks, separate from runtime security acceptance.
- Live synthetic API tests found that reservation `storage_path` used a generated UUID while the inserted row received a separate default UUID because the insert omitted `id`. The server validator correctly rejected the mismatch. Preserve 005 as applied and prepare additive migration 006 to explicitly insert the chosen ID and fail/quarantine inconsistent incomplete reservations.
- Do not apply 006 without separate owner approval. No grant expansion or RLS weakening is an acceptable workaround. Production use remains blocked on successful API/browser tests, maximum-file runtime measurement and malware/retention decisions.
- Latest local UI work adds per-service/expense/payment attachment views, owner-wide metadata storage estimates, and server/client image dimension limits. Storage estimates do not include orphan objects or authoritative provider usage; image bounds are not malware scanning.

Correction to the earlier Phase 06 local-only note: migration 005 and the validator function were later approved and applied/deployed to `archiveflow-dev`; the current function is version 2 with JWT verification enabled. This does not mean upload acceptance passed. The reservation ID/path bug remains in the applied migration and blocks the upload workflow pending separate migration 006 approval.

### Phase 06.1 corrected retry guard (2026-12-20)

The first owner-approved migration 006 checksum was superseded after review showed an existing mismatched reservation could be set back to `uploading` before its path was checked. The revised migration checks the existing row's owner/id/path relationship before returning an existing status or changing the status. It preserves the same AAL2 and role checks, owner/client validation, postgres ownership, fixed empty search path, and authenticated-only execute grant; it does not delete accepted documents or storage objects. Current checksum: `3E3F506F7E7E6416A38733C8B1B92392EBF9147376BA6B992B316DD61ED4213D`.

A fresh remote history check on `archiveflow-dev` showed migration 006 as the only pending migration. The dry run failed before execution because this CLI process could not authenticate to Postgres (`SQLSTATE 28P01`); no database mutation occurred. The previous checksum approval does not apply to the revised SQL.

### 2026-12-21 — Normalize Storage SDK metadata before document validation

The Supabase Storage JavaScript info() response uses top-level size and contentType. The validator contract uses size and mimetype, so valid uploads were rejected as storage_metadata_mismatch. Added an explicit adapter and unit coverage instead of broadening validation or trusting client MIME metadata. The Edge Function source is corrected locally; deployment is a separate approval gate. Until then, successful document finalization remains blocked. Owner-confirmed database migration 006 remains applied; no further database migration is required for this fix.

### 2026-12-21 — Deploy the validator adapter with JWT verification enabled

After owner approval, deployed only validate-client-document to archiveflow-dev using the API bundler and the CLI explicit hosted-mutation confirmation. Remote listing confirmed active version 3 and verify_jwt=true. No database migration, other function, or Storage object changed. A post-deployment runtime suite could not reach Auth; lifecycle acceptance remains open.

### 2026-12-21 — Verify Storage deletion outcomes by object integrity

The prior API test assumed that every denied Storage DELETE must return a non-null error. Storage RLS can hide a target object while returning no error and an empty deletion list. Retain the same strict security requirement by checking the returned deletion count and independently verifying document state and downloaded SHA-256 after attempts from owner AAL2 admin, another AAL2 admin, non-admin, anonymous, and owner AAL1 sessions. Archive is also checked. No RLS policy or grant was broadened; no object was deleted. This is a test correction backed by integrity checks, not a security-policy change.

### 2026-12-21 — Refresh document inventory after avatar link changes

Client photo upload, replacement and removal use the same accepted-document lifecycle. Previously, the client header updated while the Files list and its capacity estimate stayed stale until reload. ClientAvatar now emits a same-client document-change event after successful link mutations; the Files panel refreshes metadata and its estimate. Accepted photo files remain retained when the avatar link is replaced or removed.

### 2026-12-21 — Record signed URL behavior after archive

Archive prevents new calls to the document download authorization RPC, but a signed URL issued before archive remains valid until its configured 60-second expiry. Preserve the short TTL and disclose this bounded residual window in development/production security review. No attempt was made to change policy or signed URL duration remotely.

### 2026-12-21 — Rebrand product identity as ClientFlow CRM

The current product identity is ClientFlow CRM / ClientFlow, positioned for service-based businesses. Archival research and document services remain its first real-world use case. Update user-facing branding, package identity (`clientflow-web`), and planned release metadata (`v0.6.0-alpha`) while retaining the existing local path, Supabase project, applied migration history, database/storage identifiers, auth accounts, and secrets. Do not rewrite historical decision or acceptance records. Public release remains blocked on license selection and repository/name/trademark clearance; this local rebrand does not publish or push anything.

### 2026-12-21 — Keep ClientFlow CRM private and use GitHub as source backup

- Owner decision: retain ClientFlow CRM and keep `iggavrilov/clientflow-crm` private. Do not pursue open-source publication, public releases, trademark/public naming research, or MIT licensing. Earlier preparation records remain historical; current documentation must not present them as active work.
- Owner confirms the first push completed without force-push, with local and remote `main` at `611c0a6b8ff4eef4339a05f3a10cf635929abe56`, 43 commits, a clean tree, and upstream `origin/main`. The repository remains private.
- Keep GitHub Actions within free-tier limits and isolated from `archiveflow-dev` credentials. Continue ordinary commits and non-force pushes; verify upstream HEAD after each backup.
- Phase 06 development acceptance remains PASS for covered workflows with remaining items listed in `PHASE06_REMAINING_ACCEPTANCE.md`. The next Phase 07 scope is planning-only; no Phase 07 implementation or remote Supabase mutation is authorized.

### 2026-12-21 — Accept private GitHub Actions CI remediation

- The owner accepted CI commit `a461f35` after confirming private repository `iggavrilov/clientflow-crm` and successful run `50826365749` (1 minute 16 seconds). All workflow steps passed, including Vitest, production build, Chromium installation, and Playwright E2E.
- The owner-verified run matches local and remote `main` at `a461f35`. CI uses no Supabase secrets or development database access. Do not repeat GitHub setup, authentication, history remediation, or CI troubleshooting.
- This records GitHub/CI acceptance only. Phase 06 remaining stabilization items and production blockers remain as listed in the Phase 06 acceptance and production checklist.

### 2026-12-21 — Phase 06.3 stabilization status

- Phase 06 API/browser regression passed using synthetic accounts; direct service, expense and payment row attachment workflows now have authenticated browser coverage and persist across reloads. The document suite is repeatable with its own Vite test server; no duplicate server was added to Playwright config.
- Latest RLS-visible inventory found no available-object omissions or metadata mismatches. Full physical/provider usage could not be refreshed because CLI auth is not available in this process; no credentials or new login were requested.
- Keep Phase 06.3 final acceptance and Phase 07 readiness NO-GO until upload-versus-stale-cleanup concurrency is safely verified. Do not backdate timestamps or delete objects to manufacture the stale state. Production blockers remain separate.

### 2026-12-21 — Prepare Phase 06.4 stale-cleanup fixtures without cleanup

- With explicit owner authorization, created five tiny synthetic uploading reservations and matching private Storage objects for retry/expiry, validation/finalization, upload/cleanup, concurrent cleanup, and cleanup/retry scenarios. Stored exact IDs, paths, hashes, timestamps, and eligibility cutoffs in a tracked manifest. Baseline RLS checks passed; no cleanup or finalization ran.
- Destructive tests require a separate fixture-specific approval flag and UUID allowlist. Maximum planned cleanup is three named incomplete objects (1,873 bytes); two fixtures are never deletion targets. No migration, Storage policy, or Edge Function changed.
- Migration/source review confirmed the one-hour cooldown follows stale expiry's `updated_at` trigger. The first cleanup attempt after expiry marks the row failed but cannot immediately pass the cleanup audit gate. Treat this as a cleanup UX defect, not a deletion vulnerability. Keep final concurrency acceptance open until the tests run safely after natural expiry and approval.
### Phase 06.4 cleanup cooldown handling

Expiry and physical cleanup are separate user-visible steps because the expiry transition updates `client_documents.updated_at`, after which the existing database policies enforce a one-hour cooldown. The client performs no audit or Storage deletion call during that interval and reports when cleanup can be retried. A five-second client-clock margin is conservative only; server-side authorization remains unchanged and authoritative. This requires no remote schema or policy change.
