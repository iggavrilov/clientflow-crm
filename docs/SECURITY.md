# Security

Security is a release gate. Phase 01 defines controls; it does not implement production security.

## Trust boundaries and controls

- Single owner: disable public signup in Supabase Auth; provision owner deliberately; enroll TOTP MFA. The database `is_admin()` policy requires `aal2`; Cloudflare Access is an outer gate, not the application authorization layer.
- Check authenticated identity and per-record authorization on the server for every read/write/download. Enable Postgres RLS and test deny-by-default policies. Service-role credentials stay server-only and must never enter browser bundles or logs.
- Restrict storage buckets; validate content type, extension, size, signature, and association; scan where feasible; issue short-lived signed links after authorization. Never use public buckets for client files.
- Validate inputs with schemas; use parameterized queries; CSRF/origin defenses for mutations; secure, HttpOnly, SameSite cookies; CSP and security headers; rate limits; output encoding; dependency and secret scanning.
- Audit sensitive mutations and access while redacting names, contact details, document contents, tokens, and unnecessary payloads. Restrict audit access and retention.
- Separate demo and production accounts/projects, bucket namespaces, credentials, CI secrets, URLs, and backup destinations. Deny demo egress toward production APIs; do not copy data between environments.
- Protect alternate provider URLs with the same Access policy or disable direct exposure. Verify preview, worker.dev, Pages, and origin routes cannot bypass the gate.
- Define incident response, key rotation, retention, deletion, backup encryption, restore authorization, and account recovery before production use.

## Threats and mitigations

| Risk | Mitigation / proof |
|---|---|
| Unauthorized record/file access | server checks + RLS + negative API and signed-link tests |
| Credential leak | secret manager, no secrets in source/client/logs, scanning and rotation |
| Demo-to-production exposure | independent projects/secrets; automated URL/credential checks; no shared data plane |
| Malicious upload | allowlist, size limits, signature checks, isolated private storage, safe preview headers |
| Account takeover | MFA, Access, secure recovery, session revocation, audit alerts |
| Data loss/provider loss | encrypted independent exports, documented restore and migration drills |
| Injection/CSRF/XSS/abuse | schema validation, parameterized access, CSP, origin protections, throttling |

OWASP ASVS and Top 10 can inform a later verification matrix. No compliance certification is claimed. Moldova/EU privacy considerations are scoped in [privacy](PRIVACY.md).

## Development project state

The owner authorized only the Free Supabase development project `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`). The initial settings and inventory below record the pre-migration state; see Phase 02.7 for the applied migration and current verification. The owner reports the Data API is enabled, automatic grants are disabled, email authentication is enabled, anonymous sign-ins are disabled, TOTP MFA and Enhanced MFA Security are enabled. Dependency installation reported 348 packages installed, 349 audited, zero vulnerabilities, a present lockfile, and `npm install-scripts ls` passing. No service-role key is used by the frontend.

Phase 02.6 local checks: Node.js 22.21.1, npm 10.9.4, and npx 10.9.4 are available. Owner-approved exact `supabase@3.7.0` is installed as an `apps/web` devDependency; `npx supabase --version` returns `3.7.0`. npm installed four packages and reported zero vulnerabilities. `.env.local` exists, its URL reference matches `eoqmuzqqjwxdnhyewaba`, and its key has the `sb_publishable_` prefix; the value was not printed. Auth health returned HTTP 200 and the public Auth settings endpoint returned HTTP 200 with `disable_signup=true`; the endpoint did not return Site URL/redirect values. The owner confirms Dashboard URL settings. The Supabase host and npm registry initially failed DNS from the restricted shell; approved network checks succeeded (npm registry PONG and Auth health HTTP 200). No DNS settings were changed. CLI target/link reference was verified as `eoqmuzqqjwxdnhyewaba`.

Read-only remote preflight on 2026-12-19: CLI migration history showed local migration `202612180001` absent remotely; `db push --dry-run` listed exactly `202612180001_core_auth.sql`, with `dryRun=true`. The pre-migration public object inventory was empty. The CLI identified `archiveflow-dev` / `eoqmuzqqjwxdnhyewaba` and environment label `production`; the owner explicitly confirmed that this is the intended development project. Docker is unavailable. No administrator account was created.

The migration in `apps/web/supabase/migrations/202612180001_core_auth.sql` now defines composite owner foreign keys, restrictive AAL2 policies, explicit table grants, database generated status history and audits, update timestamps, and archive-only client deletion. SECURITY DEFINER functions use an empty search path, are owned by `postgres`, and have execution revoked from API roles except `is_admin()` for authenticated. Audit metadata contains only identifiers/status values/contact kind and is append-only, including a truncate trigger. Profiles are provisioned from Auth users and existing Auth users are backfilled without changing administrator flags. Email uniqueness is case-insensitive.

### Required pre-apply checks and safe application

At preflight, the owner confirmed the Dashboard Auth and URL configuration settings. The exact configured Site URL and redirect entries were not exposed to this session; the local app origin is `http://127.0.0.1:5173`. The pre-apply object inventory and migration history were inspected immediately before migration. Current database state is recorded in Phase 02.7 below.

1. The owner confirmed **Allow new users to sign up** is disabled and email/password authentication remains enabled.
2. The owner confirmed URL configuration. This app passes `window.location.origin` as the password-reset redirect; the configured Playwright/local origin is `http://127.0.0.1:5173`. The local Site URL and allowlist should include that exact origin. Add `http://localhost:5173` only if the owner also opens the app with that hostname. Do not add broad wildcard redirects.
3. Run this read-only inventory in the SQL Editor and review every row. The migration expects its core names to be unused:

   ```sql
   select 'table' as kind, schemaname as schema_name, tablename as object_name
   from pg_tables where schemaname = 'public'
   union all
   select 'view', schemaname, viewname from pg_views where schemaname = 'public'
   union all
   select 'routine', routine_schema, routine_name
   from information_schema.routines where routine_schema = 'public'
   union all
   select 'index', schemaname, indexname from pg_indexes where schemaname = 'public'
   union all
   select 'sequence', schemaname, sequencename from pg_sequences where schemaname = 'public'
   union all
   select 'trigger', event_object_schema, event_object_table || '.' || trigger_name
   from information_schema.triggers
   where event_object_schema = 'public'
      or (event_object_schema = 'auth' and event_object_table = 'users')
   union all
   select 'policy', schemaname, tablename || '.' || policyname
   from pg_policies where schemaname = 'public'
   order by 1, 2, 3;
   ```

   Stop if any expected object names already exist. Tables: `profiles`, `clients`, `client_contacts`, `leads`, `lead_status_history`, `activities`, `audit_events`. Functions: `handle_auth_user_profile`, `guard_profile_admin_flag`, `is_admin`, `touch_updated_at`, `reject_client_delete`, `check_activity_entity_owner`, `record_lead_status_change`, `capture_business_audit_event`, `capture_admin_role_audit_event`, `reject_audit_mutation`. Triggers include `on_auth_user_profile_sync` on `auth.users`, and all triggers on the seven new tables. Indexes and policies are listed in the migration. Export or document unexpected objects before proceeding. Do not drop or replace them to make this migration fit.

   Run these additional read-only inventories. They show current constraints and effective role privileges (including inherited grants) for existing public objects:

   ```sql
   -- Constraints
   select n.nspname as schema_name, c.relname as table_name, k.conname,
          k.contype, pg_get_constraintdef(k.oid) as definition
   from pg_constraint k
   join pg_class c on c.oid = k.conrelid
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
   order by c.relname, k.conname;

   -- Effective table privileges for API roles, including inherited/PUBLIC grants
   select c.relname as table_name,
          has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
          has_table_privilege('anon', c.oid, 'INSERT') as anon_insert,
          has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_select,
          has_table_privilege('authenticated', c.oid, 'INSERT') as authenticated_insert,
          has_table_privilege('authenticated', c.oid, 'UPDATE') as authenticated_update,
          has_table_privilege('authenticated', c.oid, 'DELETE') as authenticated_delete,
          has_table_privilege('authenticated', c.oid, 'TRUNCATE') as authenticated_truncate
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p')
   order by c.relname;

   -- Effective function execution privileges and SECURITY DEFINER settings
   select p.proname, pg_get_userbyid(p.proowner) as owner, p.prosecdef,
          p.proconfig as function_settings,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
   order by p.proname;

   -- Schema usage, triggers, and policies
   select has_schema_privilege('anon', 'public', 'USAGE') as anon_schema_usage,
          has_schema_privilege('authenticated', 'public', 'USAGE') as authenticated_schema_usage;
   select n.nspname, c.relname, t.tgname, pg_get_triggerdef(t.oid) as definition
   from pg_trigger t join pg_class c on c.oid=t.tgrelid
   join pg_namespace n on n.oid=c.relnamespace
   where not t.tgisinternal and (n.nspname='public' or (n.nspname='auth' and c.relname='users'))
   order by n.nspname, c.relname, t.tgname;
   select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
   from pg_policies where schemaname='public' order by tablename, policyname;

   -- Check whether migration history exists before querying it
   select to_regclass('supabase_migrations.schema_migrations') as migration_history_table;
   ```

   If the final result is non-NULL, inspect its rows with `select version, name from supabase_migrations.schema_migrations order by version;`. Compare that output with the CLI migration list; do not repair or alter history in this preflight.
4. The migration has been applied with Supabase CLI `3.7.0`, explicit `--remote=eoqmuzqqjwxdnhyewaba`, and migration runner. Do not execute the SQL manually or reset the database. Its post-apply history lists local and remote version `202612180001`; the correctly rooted dry run is up to date.
5. Rerun the read-only checks in [Database design](DATABASE_DESIGN.md#post-migration-verification). Phase 02.7 checks found all seven expected relations with RLS, required ownership FKs, AAL2 policies, triggers, SECURITY DEFINER settings, and grants. Signup remains disabled. See that document for verification queries and expected results.
6. **Owner action required before proceeding:** privately create the owner account in **Supabase Dashboard → Authentication → Users → Add user**. Enter the owner’s chosen email and a unique strong password directly in Dashboard. Do not send credentials in chat. With email confirmation behavior reviewed, add the user; the `auth.users` trigger should create one `public.profiles` row with the same UUID/email and `is_admin=false`. Verify with:

   ```sql
   select id, email, is_admin
   from public.profiles
   where id = 'OWNER-AUTH-UUID';
   ```

   Stop and report any missing/mismatched profile. Do not promote yet. Ask the owner to confirm the UUID/email match and explicitly authorize the one-row promotion. The prepared SQL is in [Database design](DATABASE_DESIGN.md#phase-027-verified-state-2026-12-19).
7. After owner approval and promotion, the owner should sign in locally at `http://127.0.0.1:5173`, choose **Настроить или подтвердить MFA**, enroll TOTP with their authenticator and verify the current code. Do not send TOTP seeds, codes, or recovery codes. The account must reach AAL2; confirm the administrator workspace opens only after that step. Stop on any authorization or MFA mismatch. Neither account creation, role promotion, nor TOTP enrollment has been performed by this session.
8. Synthetic API tests are prepared, but require synthetic admin/non-admin accounts and a foreign-owned synthetic client; do not use the owner account for destructive tests. pgTAP requires Docker and remains blocked. See [Test strategy](TEST_STRATEGY.md#phase-027-security-results).

No production deployment, DNS change, additional project, customer data, or Phase 03 implementation occurred. Remote migration application to `archiveflow-dev` was explicitly approved and completed; any further remote mutation, especially administrator promotion, awaits the owner action/confirmation above.

## Phase 02.7 post-migration result (2026-12-19)

- **Migration:** PASS. Target name/reference were reverified. The tracked migration contents matched `HEAD`; SHA-256: `4CEA091D50B5303674447BE57C83A6D0DD307B15D8D4BF1B84996C6027942C43`. Immediate pre-apply history/dry run showed exactly one pending file, `202612180001_core_auth.sql`, and pre-apply inventory found no conflicting public objects. CLI apply succeeded. Post-apply history is local=remote `202612180001`; dry run reports no pending migrations.
- **Database:** PASS for catalog checks. Seven expected tables exist and RLS is enabled. Six business tables have restrictive AAL2 policies. Composite ownership FKs for contacts, leads and lead history exist with `ON DELETE RESTRICT`. All `updated_at`, lead history, audit, audit immutability/truncate and client delete guard triggers exist. Six SECURITY DEFINER functions are owned by `postgres`, use empty search paths, and only `is_admin()` is executable by authenticated; no unexpected anon execution. Effective table grants match the intended matrix; no anon table grants, no profile UPDATE, client DELETE, audit writes/truncate or history INSERT for authenticated.
- **Auth/API:** PASS. Auth health HTTP 200, using the configured publishable key, and anonymous `clients` select HTTP 401. Owner confirms dashboard URL settings and local app origin is `http://127.0.0.1:5173`.
- **Behavioral suite:** BLOCKED / NOT RUN pending synthetic test accounts; pgTAP BLOCKED because Docker is unavailable. The real owner identity is not to be used in destructive tests.
- **Bootstrap:** NOT RUN in Phase 02.7. The owner account/profile, promotion and TOTP actions were outside that phase; see Phase 02.8 for the owner-confirmed bootstrap and remaining MFA acceptance.

## Phase 02.8 authentication acceptance (2026-12-19)

- The owner confirms the Auth user and profile were created, admin promotion succeeded, and the owner signed in and saw the CRM workspace. No credentials or owner browser session were accessed by this review.
- Source review confirms the app calls `getAuthenticatorAssuranceLevel()` before reading the profile, requires `currentLevel === 'aal2'`, and requires `profiles.is_admin === true`. `App` renders the CRM shell only when both session and authorization are present; unauthenticated or unapproved direct routes render the login gate. Database RLS also has restrictive AAL2 policies. This supports the control design, but does not independently prove the owner’s current session AAL or TOTP factor status.
- MFA enrollment/challenge, persisted browser session, reload, logout and subsequent direct-route denial were not exercised against the owner account. These require owner interaction. The owner must privately complete this sequence: sign out; open a CRM route directly and confirm the login gate; sign in and confirm no CRM shell at AAL1; enroll/verify TOTP; confirm CRM shell after MFA; reload and confirm session behavior; sign out and confirm direct routes return to login. Do not send credentials, one-time codes, TOTP secrets or recovery codes.
- Password recovery implementation uses Supabase `resetPasswordForEmail` and `window.location.origin`. No live recovery email was sent; delivery and redirect behavior remain NOT RUN until a synthetic mailbox/account is approved.
- At this checkpoint, synthetic API tests were awaiting approval. The owner later approved the three dedicated synthetic accounts and fixture writes; see the Phase 02.8 completion report below and [Test strategy](TEST_STRATEGY.md#phase-028-acceptance-status). Test writes retain append-only audit/history rows and an archived test client.
- Dashboard date and greeting were hardcoded. They now use the `Europe/Chisinau` calendar and local hour; unit tests cover Saturday, 19 December 2026 and greeting intervals. No unrelated layout redesign was made.
- No production deployment, Docker installation, customer data use or Phase 03 implementation occurred. Phase 03 remains gated on explicit owner approval.

## Phase 02.8 synthetic security acceptance update (2026-12-19)

- The owner explicitly approved promoting only synthetic `qa-admin-b` (`1f294dc3-5db0-4480-8049-92548d8b505f`). The SQL update matched both its UUID and exact synthetic email, changed only `public.profiles.is_admin`, and returned that one row as `true`. Read-only SQL then confirmed `qa-admin` and `qa-admin-b` are administrators and `qa-user` is not. The personal administrator profile was not changed.
- Both synthetic administrator accounts completed TOTP challenge and verification through the local bootstrap script. Each reached AAL2, then its test session was revoked. The local script and live tests use only the exact project and account allowlists; password and TOTP values remain in ignored local configuration.
- **PASS:** authenticated PostgREST suite against `archiveflow-dev` (one suite passed). It exercised anonymous and non-admin denial, AAL1 denial, AAL2 access, two-admin and cross-owner isolation, insert/update/delete and foreign-key boundaries, self-promotion denial, trigger-generated audit/history, audit insert/update/delete denial, timestamp updates, archive, and permanent-delete prevention.
- **PASS:** live Playwright synthetic-admin flow, including MFA prompt, TOTP verification, AAL2 workspace access, reload/session persistence, logout, direct-route protection, and axe accessibility checks. Targeted contrast and search accessible-name fixes were applied after the first axe run.
- Synthetic records are listed with UUIDs in [Test strategy](TEST_STRATEGY.md#retained-archiveflow-dev-synthetic-fixture-inventory). Two foreign-owner clients remain prospects. The API-suite client remains archived; its contact, contacted lead, activity, two lead-history records, and six audit records are retained. Audit/history rows are append-only; no privileged cleanup was performed.
- `npm run typecheck`, `npm run lint`, `npm test` (6 tests), and `npm run build` pass. The build reports a large client chunk warning. pgTAP remains **BLOCKED / NOT RUN** because Docker is unavailable; direct TRUNCATE denial was not behaviorally tested. Password recovery email delivery and the personal administrator's current AAL2 state remain **NOT RUN**.
- No production deployment, Docker installation, paid service, grant change, RLS change, or Phase 03 implementation occurred. Phase 03 remains gated on explicit owner approval.

## Phase 03 access controls and current gate

Client and incoming-request pages use the existing publishable-key Auth client and rely on database RLS, `is_admin()` AAL2 checks, owner-scoped policies, and composite owner foreign keys. Browser filtering is only for usability. Client and contact creation, incoming-request registration, and conversion use reviewed caller-privilege functions that require administrator/AAL2 authorization; direct client edits continue through existing table grants and RLS. Existing audit and lead-history triggers remain authoritative. Client deletion remains blocked; archive and restore preserve the record and related history.

The Phase 03 migration has since been explicitly approved and applied to `archiveflow-dev`; see the Phase 03.1 record below and [database verification](DATABASE_DESIGN.md#phase-031-migration-and-verification-2026-12-19). No grants or security policies were expanded. Production security acceptance is not approved.

## Phase 03.1 migration and acceptance (2026-12-19)

- **Target:** only `archiveflow-dev` / `eoqmuzqqjwxdnhyewaba`; the owner confirmed that the CLI's `production` environment label is still the intended development project.
- **Preflight:** reviewed the complete migration and effective grants/functions; verified local link and remote project, history, exactly one pending migration, and no conflicting objects or destructive schema operations. The migration SHA-256 was `45D069B78B79DB99B58CD9C7AF0403CC7E55A0E57573AF63559B26CE291DF509`. Existing synthetic roles and fixtures were inventoried before apply.
- **Apply/post-check:** CLI migration runner applied only `202612190001_phase03_clients_inquiries.sql`. Local/remote histories match and dry-run is up to date. All seven expected tables retain RLS; owner constraints, AAL2 policies, triggers, fixed-path trigger function, and authenticated-only security-invoker RPC execution match the reviewed design. Synthetic administrator flags did not change. No grants or policies were broadened.
- **Behavioral results:** the synthetic PostgREST suite passed after migration, including AAL1/AAL2, two-admin isolation, cross-owner read/write/FK denial, self-promotion, trigger-generated audits/history, timestamp updates, atomic request rollback/conversion, audit tampering, archival and delete denial. No owner credentials or real client data were used.
- **Browser:** the network-enabled authenticated Playwright suite passed synthetic sign-in/TOTP/AAL2, client/request workflows, axe checks, responsive widths 360/390/768/1024/1440, reload, logout, and protected-route checks. The first restricted-network attempt and intermediate responsive fixes failed; the final complete run passed. Full details and retained synthetic fixture inventory are in `TEST_STRATEGY.md`.
- **Outstanding:** pgTAP (Docker unavailable/prohibited), owner-specific current MFA and password recovery, full authenticated browser/accessibility/responsive acceptance, and production security review. This development acceptance is not production approval.

## Phase 04 local security review (2026-12-20)

Migration `apps/web/supabase/migrations/202612190002_phase04_client_workspace.sql` is not applied remotely. The following is a source review only; it is not evidence that the remote database already has these controls:

- Reviewed local migration SHA-256: `BEC5996AA0210865F6A46FAF0FBDEE3C98425CF2888CA45E0B0B31E7D747BAEF`.

- New case stage definitions, stage snapshots/history, institutions, service catalog, service items/status history, and client timeline all enable RLS. Each table is owner-scoped with a restrictive JWT AAL2 policy. Authenticated grants are limited to select/insert/update on mutable tables and select on append-only histories. No DELETE grant is added. PUBLIC and anon table privileges are revoked.
- Client, parent service-item, catalog, institution, stage, history, and timeline relations use owner/client composite foreign keys where cross-owner references could otherwise be submitted through PostgREST.
- `create_client_service_item` is `SECURITY INVOKER`, uses a fixed empty `search_path`, validates administrator/AAL2 and client/parent ownership, and is executable only by `authenticated`. It allocates per-client references under a transaction advisory lock. RLS and foreign keys remain the authorization boundary.
- Trigger helpers that write protected audit/history/timeline data are `SECURITY DEFINER`, owned by `postgres`, and use an empty `search_path`. Execution is revoked from `PUBLIC`, `anon`, and `authenticated`; the functions run only through their database triggers. The client creation RPC remains guarded `SECURITY INVOKER` with its existing authenticated-only execute grant.
- Audit metadata contains controlled identifiers, categories, and statuses. It does not copy client notes, service titles, contact values, or other form text. The user-facing timeline is separate, trigger-generated, and only readable through owner/AAL2 RLS. Append-only history tables expose no client write grants.
- Service items and directory entries cannot be deleted through the Data API. Clients retain the archive/restore and permanent-delete guard; a new status snapshot restores the prior prospect/active status. Case workflow cannot be switched after stage snapshots exist.
- Administrator provisioning and profile update grants remain unchanged. No Phase 04 function sets `is_admin` or replaces the mandatory administrator/AAL2 checks.
- Automatic Data API table grants remain disabled; the migration explicitly grants only intended authenticated privileges.

**Not verified on a live database:** effective remote privileges/policies, generated objects, API denial/allow behavior, AAL2, and audit/status triggers. Review and approve Phase 04.1 before any remote migration. The CLI's project label `production` is not enough to establish the target: recheck the exact project reference `eoqmuzqqjwxdnhyewaba` immediately before any later approved operation.

### Phase 04.1 live security status (2026-12-20)

The owner-approved `202612190002_phase04_client_workspace.sql` migration is applied only to `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`). Read-only catalog checks confirmed RLS and owner/AAL2 policies on each new table, no anonymous privileges, no authenticated DELETE/TRUNCATE, and no direct execution of trigger-only helpers. Existing administrator role counts remained 3 admins and 1 non-admin. The isolated Phase 02/03 API security suite passed with synthetic accounts. The Phase 04 API suite confirmed a client archive/restore defect: restore conflicts with already-present stage snapshots. A local corrective migration `202612200001_phase04_restore_idempotency.sql` is prepared but not applied pending separate owner approval. Live functional acceptance is incomplete; production security acceptance is not approved.
## Phase 04.1 live acceptance update (2026-12-20)

All three approved Phase 04 migrations are applied to `archiveflow-dev` only. Catalog review and synthetic API tests retained owner isolation, AAL2 restrictions, explicit grants, append-only audit/history behavior, and unchanged administrator roles. API and authenticated browser acceptance passed after fixing stage initialization on restore and service-reference allocation. Synthetic TOTP, session, access-control, accessibility, keyboard, and responsive checks passed.

No outstanding Phase 04.1 API/security assertion failures remain. No security policy or grant expansion was introduced. pgTAP, owner-specific MFA/recovery verification, and production security acceptance remain outstanding; Phase 05 is not ready.
# Phase 05 financial security (archiveflow-dev, 2026-12-20)

The local Phase 05 migration adds owner-scoped financial tables with RLS, restrictive AAL2 policies, explicit authenticated read grants, no anonymous grants, and no direct authenticated ledger writes. Mutations use postgres-owned `SECURITY DEFINER` RPCs with empty `search_path`, explicit owner/admin checks, and authenticated-only execution. Composite owner/client/service relationships prevent cross-owner references. Payment allocation locks its receipt and obligation rows and validates matching client, owner, currency, available receipt balance, and effective obligation balance.

Financial history and security audit are database-generated and append-only. Financial records cannot be deleted through the application. Corrections use reasoned adjustments, status events, allocation events, or refunds. New service fee and planned government fee columns are writable through checked RPCs; direct service-item UPDATE privileges are restricted to existing non-financial editable columns. The approved Phase 05 migrations are applied to archiveflow-dev only. Live synthetic catalog and API checks passed: owner-scoped RLS/AAL2 policies remain in force, anon has no financial table access, authenticated roles have no direct ledger writes, and business RPCs retain postgres ownership, fixed empty `search_path`, and authenticated-only execution. Service outcome history is append-only. This development check is not production approval.

## Phase 05.1 service outcome migration (applied to archiveflow-dev)

Service workflow status (`completed`) and actual financial result are distinct. A completed task, application, or case does not automatically authorize a success fee. The applied `202612200004_phase05_service_outcomes.sql` adds an explicit result, owner-scoped append-only outcome history, and an AAL2 administrator-only RPC with fixed empty `search_path`. Direct outcome writes remain excluded; outcome history is read-only to authenticated administrators under AAL2 and its trigger-generated audit data contains only old/new outcome values. A success-conditioned fee stays future until `successful` is explicitly recorded. `partial` requires an explicit agreed amount, stored with the service and appended as a reasoned obligation adjustment; the owner separately changes it to due. Negative/no-document/discontinued outcomes cancel only unallocated success-conditioned fees. Existing completed rows are not reinterpreted as successful. Migration SHA-256: `48A489B3BFCCB7D0B5664A39EFB5913345536CE824340F92EA04A72E6A33FAC3`. The development-only result does not approve production use.

## Phase 06 private document controls (prepared locally, migration not applied)

- `202612200005_phase06_private_documents.sql` is a local draft. It creates a private bucket and owner/AAL2 RLS policies for document metadata and storage objects. It has not been applied remotely.
- Browser upload supports PDF/JPEG/PNG up to 25 MiB, checks the leading signature, and stores only an opaque generated object key. These browser checks are bypassable by direct API clients; storage enforces declared MIME and size, not malware safety or byte signatures. Do not upload real identity, civil, family, or financial documents until server-side content inspection/scanning and retention/incident procedures are accepted.
- Database RPCs recheck administrator/AAL2, owner and client state. Authenticated users cannot directly insert/update/delete metadata or update/delete storage objects. Download authorization is audited and signed links last 60 seconds. Archive prevents future signing and hides an object; it does not erase the object, and already-issued links can remain usable until their short expiry.
- Before any remote apply, inventory `storage.buckets` and all `storage.objects` policies, ensure the chosen bucket ID and policy names are unused, confirm no broad existing storage policy grants access to that bucket, inspect migration history/dry-run and verify the exact development project. The migration currently fails on bucket/policy name collision by design rather than modifying existing objects.

### Phase 06.1 preflight result and NO-GO (2026-12-20)

Read-only preflight of `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`) found no buckets, objects, Storage policies, or proposed-name conflicts; both Storage tables have RLS enabled. Authenticated and anonymous roles have underlying Storage table grants, but there are no policies allowing access. Existing public tables retain RLS, existing client/audit policies remain owner/admin and AAL2 scoped, and existing `is_admin()` privileges are unchanged. Migration history matches through 004 and dry-run lists only the checksum-verified 005 migration. No changes were applied.

The proposed 005 migration is **NO-GO** until its finalization RPC verifies actual `storage.objects.metadata` size and MIME against the reservation, and the implementation defines recovery for rows/objects left uploading after interruption. Browser-only byte signature checks are bypassable; malware scanning/server-side byte inspection remains a high-severity production gate. Supabase documents that private signed URLs bypass RLS until expiry and cannot be individually revoked; the current 60-second expiry bounds but does not eliminate post-archive access. See [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [schema guidance](https://supabase.com/docs/guides/storage/schema/design), and [signed URL downloads](https://supabase.com/docs/guides/storage/serving/downloads).

### Phase 06.2 remediation (local only)

The later local revision supersedes the earlier migration proposal. Finalization is no longer executable by `authenticated`; only `service_role` can invoke the database finalizer. The `validate-client-document` Edge Function first validates the JWT with Supabase Auth, requires `aal2`, verifies the current profile administrator role, checks document ownership/path/state, obtains Storage file metadata, downloads only the owner-bound private object, verifies actual signature/size, computes SHA-256, and invokes the service-only RPC. The service key is an Edge Function secret and is not part of the frontend or repository. The RPC locks the row and checks expected bucket/path/owner/client, actual Storage `size` and `mimetype`, state, and checksum. Repeated finalization with the same checksum is idempotent; concurrent finalizers serialize on the row lock.

Upload reservation IDs make retries idempotent. Upload remains non-upsert; if Storage succeeded but the response was lost, the same retry invokes validation on the existing object. Reservations older than 24 hours can be marked failed; supported Storage API cleanup is restricted to the owner’s failed, incomplete objects after a one-hour grace period. A status transition, cleanup request, and confirmed object removal have audit events. Accepted or archived document objects cannot be removed through client Storage policies. This lifecycle has not been live-tested; a long-running upload overlapping stale cleanup is an outstanding concurrency scenario.

Server signature validation checks PDF/JPEG/PNG signatures and the configured 25 MiB cap and computes a SHA-256 digest. This does not detect malware. The Edge Function buffers the file in memory, and its 2-second CPU limit must be measured for the 25 MiB upper bound. Do not use real sensitive documents until runtime/resource testing, malware scanning or an approved compensating process, and incident/retention procedures are accepted. Supabase signed URLs remain valid until their 60-second expiration after archiving.

Owner-verified migration history and dry-run evidence later confirmed Phase 05 migrations 003/004 applied and Phase 06 migration 005 as the only pending item. This does not constitute fresh security acceptance for the local 005 design. Remote application remains explicitly unapproved.

## Phase 06 client document UI and storage guardrails (local only)

The current UI uses private Storage objects and short-lived signed URLs only after the database download-authorization RPC. The document viewer fetches bytes into a temporary Blob URL and revokes that URL on close/replacement. PDF display delegates rendering to the browser's native PDF viewer; images are displayed from Blob URLs. No third-party document service is used. Native browser viewers vary, and PDF preview is not PDF sanitization. Downloads may still open in a user-selected external application, so untrusted active content remains an acceptance concern.

The 1 GiB indicator is only a per-client estimate derived from known metadata rows and is not the authoritative project Storage quota meter. Supabase currently lists 1 GB Free project file storage and a 50 MB global file limit; the local bucket design is 25 MiB per file. Edge Function hosted limits list 256 MB memory, 2 s CPU, and 150 s Free wall clock, so buffering and hashing a maximum-size file needs measured runtime acceptance. [Storage quota](https://supabase.com/docs/guides/storage/pricing), [file limits](https://supabase.com/docs/guides/storage/uploads/file-limits), [Edge Function limits](https://supabase.com/docs/guides/functions/limits).

No malware-scanning service is configured. Options for later evaluation include a self-hosted ClamAV/clamd scanner (requires an approved compute host and operational patching), a separately approved commercial scanning service, or managed server-side scanning with an explicitly reviewed privacy/data-processing agreement. External scanning is not authorized. Signature validation detects format mismatch only, not malware. Production document handling remains blocked pending scanning decision, retention/backup/incident controls and legal/privacy review.

### Phase 06.1 live checkpoint

Migration 005 is applied to the development project only. Its private bucket, RLS policies, owner/client constraints and function grants passed read-only catalog checks. A synthetic live upload identified a reservation UUID/path mismatch; exact path validation rejected it before finalization. Treat uploads as unavailable until corrective migration 006 is separately approved and applied, then rerun API/browser acceptance. Do not work around this with broader grants, relaxed path checks, or direct table writes. Failed synthetic upload artifacts are retained until counted and safely reconciled through the approved cleanup lifecycle. The currently deployed function predates the latest image-dimension bounds check. Signature, metadata and dimension checks do not provide malware detection. Production use remains blocked.

The Phase 06.1 development function version 2 is active with JWT verification enabled and contains the latest caller-RLS and image-dimension validation source. A count-only read-only inventory found 15 synthetic incomplete `uploading` metadata rows and 10 synthetic objects in the private bucket; no IDs or paths were emitted, and no cleanup was performed. Migration 006 checksum: `E7946713EB4B1F09B8E0661E0D3AC652F01530941EACD92CF478C7CC55D92A57`. This exact migration is still unapplied; its quarantine and path correction require explicit approval.

### Phase 06.1 preflight hold

A second review found that retrying an existing mismatched reservation could reactivate it before path validation. The local migration now verifies path consistency before any existing-row return or state transition. Current checksum is `3E3F506F7E7E6416A38733C8B1B92392EBF9147376BA6B992B316DD61ED4213D`; approval for the prior `E794...` file no longer applies. A fresh migration list showed 006 sole pending, but the fresh dry run failed to authenticate to Postgres (`cli_login_postgres`, SQLSTATE 28P01). Nothing was applied. No accepted or archived document/object is deleted by the migration; its only data update marks mismatched `uploading` metadata rows failed. Migration application remains blocked pending a successful dry run and approval of the corrected checksum.

### Phase 06.1 post-migration security acceptance (2026-12-21)

The owner confirmed migration 006 applied on the exact development project; no migration was applied by this acceptance run. Read-only checks found RLS enabled on all four document tables, a private 25 MiB bucket and three Storage policies requiring AAL2 and administrator authorization. Direct authenticated document insert/update/delete is denied; the reservation RPC is authenticated-only and finalization is service-role-only. Audit direct writes remain denied. Synthetic inventory found no owner mismatch or orphan Storage object, and no cleanup was performed. The current deployed validator still rejects valid uploads because it does not normalize Supabase Storage SDK info() fields (contentType to expected mimetype). The local fix is tested but has not been deployed; do not treat upload acceptance as passed. Migration/security catalog evidence does not establish full runtime acceptance.

### Phase 06.1 post-deployment status (2026-12-21)

The corrected validate-client-document function is deployed to archiveflow-dev as active version 3 with JWT verification enabled. The deployment did not alter database policies or other functions. Catalog-level AAL2, admin, RLS and audit checks are recorded above. Authenticated runtime validation after deployment is BLOCKED because Auth health and synthetic sign-in requests fail at network fetch in this execution environment. No claim of positive upload or full runtime security acceptance is made.

## ClientFlow rebrand compatibility note (2026-12-21)

The product's visible name is now ClientFlow CRM. Rebranding does not rename or alter the `archiveflow-dev` Supabase project, project reference, applied migrations, schema, Storage bucket/policies, Edge Function, test-account email domains, credentials, or local environment variable names. Existing acceptance and decision records retain their original historical branding. The local checkout remains `C:\ArchiveFlowCRM`; see [GitHub publication readiness](GITHUB_PUBLICATION.md) for the other retained legacy identifiers and public-release blockers.

## Phase 06.1 Storage deletion regression — 2026-12-21

Authenticated Storage DELETE responses must be judged by whether an object was actually removed, not only by the SDK `error` field. For accepted or archived documents, the synthetic API suite treats a no-error empty result as an RLS denial and independently re-reads document status/SHA-256 and downloads the file to verify bytes. It rejects a successful response containing any deleted object. The policy permits cleanup only for an owned failed upload after its cooldowns; accepted and archived documents are not physically deletable through normal authenticated access. This evidence is development-only and does not establish production security acceptance. No policy changes were made.

Remaining production gates include a maximum-size runtime benchmark, concurrency/reconciliation tests, malware-scanning strategy, provider-level storage reconciliation, and operational retention/backup/incident procedures. Signature validation does not detect malware.

### Phase 06.2 runtime evidence and remaining risks (2026-12-21)

The development suite verifies actual upload validation and download hashes through the 25 MiB limit. A one-minute signed download issued while a file is available remains usable until expiry if the file is archived afterward; archival blocks new authorizations, but does not revoke an already issued URL. Keep the URL lifetime short and treat this bounded window as a documented residual access period. Accepted and archived objects remain non-replaceable and non-deletable through tested authenticated Storage paths; direct upsert attempts from owner AAL2, owner AAL1, another admin, non-admin and anonymous callers did not change the object hash. No RLS/grant change was made.

Read-only synthetic metadata totals are recorded in TEST_STRATEGY.md. They are not provider Storage usage: incomplete rows may lack objects, and archived/failed objects are hidden by ordinary RLS. Do not infer physical capacity from these sums. Production requires provider quota monitoring and an authorized reconciliation process that respects retention and audit requirements.

### Phase 06.3 security acceptance update (2026-12-21)

The synthetic API regression passed (4 files / 9 tests), including two-admin isolation, owner/client association checks, AAL1/non-admin/anonymous denial, audit integrity and accepted/archived object replacement/deletion protection. Browser suites passed for document lifecycle and row-level association panels. A latest RLS-scoped inventory found no available-object omissions, unexpected visible objects or available size/MIME mismatches; 15 failed legacy path mismatches remain quarantined and inaccessible. A full physical inventory could not be refreshed because CLI authentication is unavailable in this execution environment. No cleanup, migration, policy change or function deployment occurred.

The upload-versus-stale-cleanup race is still unverified and remains a development security blocker. Do not backdate reservation timestamps or run object cleanup without a separately approved, isolated synthetic test. Provider-wide Storage usage is unknown. Signature and metadata verification still do not detect malware or neutralize active PDF content. Production readiness remains NO-GO.

### Phase 06.4 concurrency fixture status (2026-12-21)

Five small synthetic uploading records/objects are reserved for barrier-synchronized concurrency tests. Their exact identifiers, paths, hashes, and strict staleness windows are recorded in the fixture manifest linked by `PHASE06_REMAINING_ACCEPTANCE.md`. Baseline owner/path checks pass and Storage download is denied while state is `uploading`. No cleanup ran. Destructive tests are gated on both an environment opt-in and an explicit list of separately approved fixture UUIDs; they cannot reach other object paths.

The cleanup transition updates `updated_at`; the existing one-hour age condition then prevents the following audit/delete step from running immediately. This is a cleanup UX defect, not a confirmed unauthorized deletion path. Keep the concurrency scenario unverified until the naturally stale fixtures reach their cutoffs and the owner separately approves the exact three-object plan. The owner can inspect the read-only aggregate/per-fixture SQL query without changing database state.
Incomplete document upload cleanup is a two-step lifecycle. A stale uploading row is first transitioned to failed, which restarts its `updated_at` cooldown. The client reads the owner-visible row and does not call Storage DELETE during the one-hour cooldown. Later cleanup still requires the existing AAL2 owner RPC and Storage policies; accepted and archived documents are not eligible for physical deletion through this path. Client time is only a conservative preflight; database policy remains authoritative.
