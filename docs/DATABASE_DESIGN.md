# Database design

Use Postgres UUID primary keys, `timestamptz` in UTC, explicit currency codes, foreign keys, check constraints, and indexes for common owner-scoped search/filter paths. Enable RLS on every exposed table. Prefer soft archive for business records; immutable history/audit rows are append-only. The core migration is `apps/web/supabase/migrations/202612180001_core_auth.sql`.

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

## Authorization and ownership foundation

`profiles.id` references `auth.users`; an Auth trigger creates a non-admin profile, syncs Auth email changes, and a backfill covers existing Auth users. The trigger never trusts user metadata for roles. Email uses a case-insensitive unique index. Administrator promotion is allowed only to the `postgres` database role; API roles cannot update profiles. `public.is_admin()` requires both the profile flag and JWT assurance level `aal2`; it has a fixed empty search path, owner `postgres`, and execute is revoked from `PUBLIC` and `anon`.

Each business table has an RLS policy bound to the authenticated owner and administrator status. Restrictive AAL2 policies are additional gates on business tables. Explicit grants keep `anon` out, profiles read-only, history read-only, audit read-only, clients/contacts/leads without DELETE, and activities read/insert only. These grants work with automatic Data API grants disabled. Child ownership is enforced by composite foreign keys: contacts and leads reference `(client_id, owner_id)` and lead history references `(lead_id, owner_id)`. The current polymorphic activity trigger verifies client and lead owner references; when future entity tables are introduced, extend this validation before allowing their activity type.

Database triggers maintain `updated_at`, append lead status history, and generate audit records for client/contact/lead mutations. Audit events keep only identifiers and controlled fields; authenticated clients cannot insert, update, delete, or truncate them. Clients are archived by setting `status='archived'` and `archived_at`; a database trigger rejects all client DELETE operations and child foreign keys use RESTRICT. The migration is intentionally non-idempotent and must run through the Supabase CLI migration runner so it is applied atomically.

## Post-migration verification

These read-only queries were run in the `archiveflow-dev` database after migration `202612180001` was applied. They can be rerun in SQL Editor to verify the current state. Expected results: all seven relations have RLS enabled; every core table has policies; all listed triggers exist; composite foreign keys use RESTRICT; authenticated has no direct audit/history insert or client delete, and anon has no client SELECT. A mismatch is a stop condition.

```sql
-- Relations and RLS state
select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('profiles','clients','client_contacts','leads','lead_status_history','activities','audit_events')
order by c.relname;

-- Policy inventory, including permissive/restrictive and role scope
select tablename, policyname, permissive, roles, cmd
from pg_policies where schemaname = 'public' order by tablename, policyname;

-- Explicit API privilege checks
select
  has_table_privilege('anon','public.clients','SELECT') as anon_can_read_clients,
  has_table_privilege('authenticated','public.audit_events','INSERT') as auth_can_insert_audit,
  has_table_privilege('authenticated','public.audit_events','UPDATE') as auth_can_update_audit,
  has_table_privilege('authenticated','public.audit_events','DELETE') as auth_can_delete_audit,
  has_table_privilege('authenticated','public.audit_events','TRUNCATE') as auth_can_truncate_audit,
  has_table_privilege('authenticated','public.lead_status_history','INSERT') as auth_can_insert_history,
  has_table_privilege('authenticated','public.clients','DELETE') as auth_can_delete_clients,
  has_table_privilege('authenticated','public.profiles','UPDATE') as auth_can_update_profiles;

-- Ownership foreign keys and delete behavior
select conrelid::regclass as child_table, conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where contype = 'f' and connamespace = 'public'::regnamespace
  and conrelid in ('public.client_contacts'::regclass,'public.leads'::regclass,'public.lead_status_history'::regclass)
order by 1, 2;

-- Auth profile provisioning trigger (must be on auth.users)
select event_object_schema, event_object_table, trigger_name, event_manipulation
from information_schema.triggers
where event_object_schema = 'auth' and event_object_table = 'users'
  and trigger_name = 'on_auth_user_profile_sync';

-- Timestamp, history, audit, and deletion protection triggers
select event_object_table, trigger_name, event_manipulation, action_timing
from information_schema.triggers
where trigger_schema = 'public'
  and event_object_table in ('profiles','clients','client_contacts','leads','lead_status_history','audit_events')
order by event_object_table, trigger_name, event_manipulation;

-- SECURITY DEFINER inventory and fixed search paths
select p.proname, pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer, p.proconfig as function_settings,
       p.proacl as execute_acl
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prosecdef
order by p.proname;

-- Auth users without profiles (expected zero after provisioning/backfill)
select count(*) as auth_users_missing_profile
from auth.users u left join public.profiles p on p.id=u.id where p.id is null;
```

For the privilege query, all values must be `false`. RLS policies should include restrictive `*_aal2_gate` policies for all business tables. Composite contact/lead/history FKs must show both owner and referenced ID columns and `ON DELETE RESTRICT`. `auth_users_missing_profile` should be zero. The security API and pgTAP suites add behavioral verification; catalog queries alone do not prove successful Auth MFA flows.

## Phase 02.7 verified state (2026-12-19)

The owner approved applying only `202612180001_core_auth.sql` to `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`). The migration file SHA-256 was `4CEA091D50B5303674447BE57C83A6D0DD307B15D8D4BF1B84996C6027942C43`; its working tree contents matched the committed version before application. The pre-apply history/dry run showed exactly that one migration pending. The CLI applied it successfully, and the post-apply migration list matches local and remote version `202612180001`. A correctly rooted post-apply dry run reported `upToDate=true` with no pending migrations.

Read-only catalog verification found exactly seven expected public tables, RLS enabled on each, six restrictive AAL2 gate policies, three composite ownership foreign keys with `ON DELETE RESTRICT`, all timestamp/history/audit/archive triggers, six SECURITY DEFINER functions owned by `postgres` with an empty search path and no unexpected API execution rights, case-insensitive profile email uniqueness, and expected effective grants. `anon` has no table privileges; `authenticated` has no profile update, client delete, audit insert/update/delete/truncate, or status-history insert privilege. The AAL2 workspace behavior remains subject to the synthetic-account API test and owner first-login check.

The Auth health endpoint returned HTTP 200; Auth settings report `disable_signup=true`. A direct anonymous PostgREST read of `clients` returned HTTP 401. At Phase 02.7 close, owner account creation, administrator promotion and TOTP enrollment had not been performed by this session. Keep the prepared SQL below owner-confirmed and run it only after the owner requests promotion:

```sql
select current_user;

update public.profiles
set is_admin = true, updated_at = now()
where id = 'OWNER-AUTH-UUID'
  and lower(email) = lower('OWNER-EMAIL')
  and is_admin = false
returning id, email, is_admin;
```

The first query must return `postgres`; the update must return exactly the single owner profile confirmed by the owner. Do not use this statement for a test identity or an unconfirmed UUID.

## Phase 03 local migration draft (not applied)

`202612190001_phase03_clients_inquiries.sql` adds generated client references (`CL-######`), Latin-script names, preferred channel, a generated simple-language search vector, follow-up indexes, a missing contact `updated_at`, and assessment/notes/follow-up/conversion fields on leads. It canonicalizes contact values before writes and aborts on normalized duplicate contact collisions. Primary contact uniqueness is one per client; a fixed-path `SECURITY DEFINER` trigger demotes the prior primary in the same transaction. New security-invoker RPCs create a client with contacts atomically, register a request with either an existing or new client, and convert an eligible request to active engagement. Each RPC checks `public.is_admin()` (including AAL2); execute is revoked from `PUBLIC` and `anon` and granted only to `authenticated`. No table grants, RLS policies, or ownership constraints are broadened.

This migration was subsequently approved and applied to `archiveflow-dev` as recorded in Phase 03.1 below. Before any later migration, inspect the target catalog and history, review the complete diff, run tests in a disposable local Supabase stack where available, and obtain explicit approval. Never use `db reset` against `archiveflow-dev`.

## Phase 03 client and request workflows (2026-12-19)

- Client records extend the existing `clients` table. Generated stable references/search vectors and normalized contact duplicate candidates avoid a parallel client model. Duplicate matches require human judgment; ambiguous records are never merged automatically.
- Incoming requests continue to use `leads` and automatic `lead_status_history`. Database RPCs atomically create a new client with contacts plus request, or convert an eligible request into active engagement. Full order creation remains a later milestone.
- The dashboard shows only metrics supported by the implemented client/request tables; order/payment metrics remain explicitly unavailable.
- The additive migration `202612190001_phase03_clients_inquiries.sql` was subsequently approved and applied as documented in Phase 03.1 below; remote migration application is never automatic.
- Phase 03 does not connect the public website, alter Formspree, expand table grants, create Orders/documents/payments, or claim production readiness.

## Phase 03.1 migration and verification (2026-12-19)

The owner approved and the CLI migration runner applied only `202612190001_phase03_clients_inquiries.sql` to `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`). Preflight found exactly one pending migration and no conflicts. The additive migration was reviewed as atomic; no destructive table/policy/grant changes were present. Post-apply local/remote history matches and the remote dry run is up to date. The seven existing public tables retain RLS and the existing ownership/AAL2/audit controls. The three Phase 03 RPCs are `SECURITY INVOKER`, have fixed empty search paths, are owned by `postgres`, and are executable by `authenticated` only; their internal checks require administrator/AAL2 and validate client ownership. The primary-contact maintenance trigger function is `SECURITY DEFINER`, owned by `postgres`, has an empty search path, and cannot be invoked by API roles directly. Synthetic administrator roles were unchanged.

To independently verify the post-apply state in SQL Editor (read-only):

```sql
-- Applied migration history; expect 202612180001 and 202612190001.
select version, name
from supabase_migrations.schema_migrations
where version in ('202612180001', '202612190001')
order by version;

-- Every expected table is present and RLS-enabled; expect seven true rows.
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r'
  and c.relname in ('profiles','clients','client_contacts','leads','lead_status_history','activities','audit_events')
order by c.relname;

-- Phase 03 columns.
select table_name, column_name, data_type
from information_schema.columns
where table_schema='public' and (
  (table_name='clients' and column_name in ('client_reference','first_name_latin','preferred_channel','search_vector')) or
  (table_name='client_contacts' and column_name='updated_at') or
  (table_name='leads' and column_name in ('initial_assessment','internal_notes','next_follow_up_at','converted_at'))
)
order by table_name, column_name;

-- Migration functions, owners and security mode.
select p.proname, pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer, p.proconfig as function_settings,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname in ('create_client_with_contacts','create_incoming_request','convert_incoming_request','normalize_client_contact','keep_one_primary_client_contact')
order by p.proname;

-- Phase 03 and inherited security triggers.
select event_object_table, trigger_name, event_manipulation, action_timing
from information_schema.triggers
where trigger_schema='public'
  and event_object_table in ('clients','client_contacts','leads','audit_events','lead_status_history')
order by event_object_table, trigger_name;
```

Expected RPC rows: `security_definer=false`, owner `postgres`, `anon_execute=false`, and `authenticated_execute=true`. The primary-contact trigger function has `security_definer=true`, owner `postgres`, and both API execute values false. Compare full policy/FK/grant inventories with the earlier verification queries in this document. The successful synthetic API suite provides behavioral checks, but pgTAP remains unrun because Docker is unavailable. No service-role key or real customer data was used.

## Phase 04 client-centric case workspace (2026-12-20)

`202612190002_phase04_client_workspace.sql` is additive and local only. It extends `clients` with names, birth/residence/history fields, a case workflow key/state, and the pre-archive status needed for a safe restore. It preserves `client_reference`, identity numbering, contacts, leads, audit events, and the existing role model. The existing `create_client_with_contacts(jsonb,jsonb)` RPC is replaced in place with a compatible version that accepts new optional client columns and still creates the client plus contacts in one transaction.

The migration adds:

- `case_stage_definitions` for owner-scoped default/custom process definitions; `client_case_stages` snapshots stages per client; `client_case_stage_history` records status changes.
- `institutions` and `service_catalog` as owner-scoped configurable directories. Deactivation preserves existing references.
- `client_service_items` with hierarchical per-client references and composite owner/client/parent/catalog/institution constraints; `client_service_status_history` is trigger-generated.
- `client_timeline_events`, a user-facing, append-only, trigger-generated timeline distinct from `audit_events`.
- RLS with explicit owner/AAL2 policies, minimal authenticated table grants, updated-at/status/audit/history/timeline triggers, and one `SECURITY INVOKER` RPC for safe service-item creation.

Service-item references are allocated while holding a transaction advisory lock on the client. Root items start at `1.0`; child references extend their parent. A composite foreign key prevents cross-owner/client parent links, and a trigger rejects parent cycles or a child reference that does not extend its parent. The case workflow is fixed after stage snapshots are initialized so the snapshot cannot drift from the client's workflow field. Stage label/order changes are snapshots for future clients only.

### Read-only SQL verification after a future approved apply

Do not run migration or mutation statements from these checks. Before any application, the owner must approve Phase 04.1 separately. After an approved apply, run:

```sql
-- Migration ledger: expect Phase 02, 03 and exactly the reviewed Phase 04 version.
select version, name
from supabase_migrations.schema_migrations
where version in ('202612180001','202612190001','202612190002')
order by version;

-- New tables and RLS; expect eight true rows.
select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r'
  and c.relname in ('case_stage_definitions','client_case_stages','client_case_stage_history',
    'institutions','service_catalog','client_service_items','client_service_status_history','client_timeline_events')
order by c.relname;

-- Additive client columns; expect every named field to exist.
select column_name, data_type
from information_schema.columns
where table_schema='public' and table_name='clients'
  and column_name in ('first_name_latin','last_name_latin','date_of_birth','date_of_birth_precision',
    'place_of_birth','residential_address','nationality','alternative_names',
    'historical_information_status','case_workflow_key','case_state','status_before_archive')
order by column_name;

-- Owner/AAL2 policies; every listed table should have owner and restrictive AAL2 policies.
select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname='public' and tablename in ('case_stage_definitions','client_case_stages',
  'client_case_stage_history','institutions','service_catalog','client_service_items',
  'client_service_status_history','client_timeline_events')
order by tablename, policyname;

-- Composite ownership constraints for client/owner and nested service references.
select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where connamespace='public'::regnamespace and contype='f'
  and conrelid in ('public.client_case_stages'::regclass,'public.client_case_stage_history'::regclass,
    'public.client_service_items'::regclass,'public.client_service_status_history'::regclass,
    'public.client_timeline_events'::regclass)
order by table_name::text, conname;

-- Function owner, security mode, fixed search_path, and effective execute rights.
select p.proname, pg_get_userbyid(p.proowner) as owner, p.prosecdef as security_definer,
       p.proconfig as function_settings, p.proacl as function_acl,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('create_client_with_contacts','create_client_service_item',
  'seed_default_case_workflows','initialize_client_case_stages','prevent_case_workflow_switch',
  'record_client_case_stage_change','validate_service_item_parent','record_client_timeline_event',
  'record_service_item_status_change','capture_phase04_audit_event')
order by p.proname;

-- Updated-at, workflow, status-history, audit, timeline and delete-blocking triggers.
select event_object_table, trigger_name, event_manipulation, action_timing
from information_schema.triggers
where trigger_schema='public' and event_object_table in ('clients','case_stage_definitions',
  'client_case_stages','institutions','service_catalog','client_service_items')
order by event_object_table, trigger_name, event_manipulation;

-- Effective table ACLs. New tables should have no anon/PUBLIC rights and no authenticated DELETE.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema='public' and table_name in ('case_stage_definitions','client_case_stages',
  'client_case_stage_history','institutions','service_catalog','client_service_items',
  'client_service_status_history','client_timeline_events')
order by table_name, grantee, privilege_type;
```

Expected: eight new tables with RLS enabled; every new policy includes `public.is_admin()` plus `auth.uid()` owner scoping, and a restrictive `aal2` predicate. `create_client_service_item` and `create_client_with_contacts` are security-invoker functions owned by `postgres`, not executable by PUBLIC/anon and executable by authenticated. Trigger helpers are security-definer, owned by `postgres`, empty search path, and not directly executable by API roles. Authenticated must have no DELETE on new tables; history/timeline must have no INSERT or UPDATE grants. The CLI migration runner must report no migration error and the subsequent dry run must show no pending migration. **None of these remote checks have been run for Phase 04.**

### Phase 04.1 live status (2026-12-20)

The approved `202612190002_phase04_client_workspace.sql` migration was applied to `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`) after checksum, target, migration-history, dry-run, and read-only conflict/security checks. Post-apply checks confirmed the eight RLS tables, owner/AAL2 policies, restricted grants, triggers, and preservation of pre-test record counts. The Phase 04 client archive/restore API test found that restoring a client re-inserts its existing stage snapshots and violates their unique constraint. A local correction, `202612200001_phase04_restore_idempotency.sql`, is prepared but not applied and requires separate explicit approval. The CLI's `production` label is an environment label; the owner confirmed the project reference is the development target. See `TEST_STRATEGY.md` for results and the retained synthetic fixture inventory.
## Phase 04.1 database acceptance update (2026-12-20)

The Phase 04 workspace schema, owner-approved restore-idempotency correction, and owner-approved service-reference correction are applied in `archiveflow-dev` only. Post-migration inspection retained the existing owner/AAL2 RLS model, explicit grants, protected audit/history triggers, and administrator roles. The restore correction uses `ON CONFLICT DO NOTHING` for already-snapshotted case stages, preserving case progress. The service RPC now generates `1.0`, `1.1`, `1.2` (and subsequent root/child references) while preserving legacy references. Synthetic API acceptance passed for archive/restore, exact references, ownership, and the covered workflows.

Migration `202612200002_phase04_service_reference_format.sql` is applied. The synthetic API suite now passes exact child-reference assertions and the broader security/workflow matrix. pgTAP remains blocked by unavailable/prohibited Docker.
# Phase 05 financial ledger (applied to archiveflow-dev, 2026-12-20)

`202612200003_phase05_financial_management.sql` is additive. It adds a preferred settlement currency and service fee, condition, due-date, and planned government-fee fields to existing client/service records. It creates expense, obligation, adjustment, payment/refund, current allocation, allocation event, obligation status event, financial history, and conversion snapshot tables. Owner/client/service composite foreign keys prevent mismatched relationships. Financial records are retained; clients and services continue to use the existing archive model.

Amounts use PostgreSQL `numeric(18,2)`. Supported currencies use two minor-unit digits. Conversion rates are stored as `numeric(20,10)`; the saved direction is either target-per-source or source-per-target. Both the browser calculation and database RPC use half-up rounding to two decimal places. There is no external rate lookup and no automatic historical recalculation.

## Ledger calculation rules

- Agreed professional fees are the current principal plus append-only signed obligation adjustments. Free fees are zero. Advance fees are due immediately; success-conditioned fees require an explicit successful service outcome; specified-date fees become due on or after the saved date; custom conditions remain future until manually marked due. A completed workflow status is not evidence of success. No-document, official-negative, and cancelled/discontinued outcomes cancel an unallocated success-conditioned obligation. Partial outcomes remain future until an owner records the agreed amount and a reasoned due decision. The approved correction `202612200004_phase05_service_outcomes.sql` is applied in archiveflow-dev.
- Planned expenses are excluded from actual expense totals. Incurred and paid expense records count as actual expense. Owner-paid cash outflow counts only when status is paid. Client-paid expenses are reported separately and are not owner outflow or a reimbursement receivable. Expenses included in a fixed service price cannot also be reimbursable.
- A qualifying non-client-paid reimbursable expense creates one expense reimbursement obligation. Its balance is adjusted through reasoned entries, not by rewriting its original principal. A cancelled reimbursement cannot be deleted.
- Net receipts equal receipt records less immutable refund records. Allocated amounts remain linked to both payment and obligation; the same payment is not duplicated when shown under multiple services. Allocation is limited by remaining unrefunded receipt value and effective due obligation value. The payment row is locked during allocation to serialize competing allocations.
- Unallocated credit is net receipts less current allocations, calculated by currency. Outstanding due is due service fees plus due reimbursable expenses less allocations, also by currency. Future conditional obligations are not current receivables. Refunds above unallocated receipt balance require the owner to release allocations first.
- Net cash result is net receipts less owner-paid expense cash outflow. It is not accounting profit or tax margin. No currencies are summed together. A conversion is a separately recorded historical agreement and does not rewrite ledger amounts.

Example: a €120 success-conditioned service becomes due only after an explicitly recorded successful outcome; the owner records a paid €35 reimbursable expense; the client pays €200; €80 is allocated to the service and €35 to the expense; and an €85 refund is recorded after those allocations are released as needed. Net receipts are €115, unallocated credit is €0, and outstanding due is €40 (the unpaid service balance). Owner-paid outflow is €35 and net cash result is €80. All figures remain EUR and none are counted twice.

Corrections append obligation adjustments, allocation events, status events, refunds, and audit/history records. Financial details and client statements exclude internal notes. Receipt references are placeholders for a future private file association; these migrations do not add storage.

Migration `202612200003_phase05_financial_management.sql` is applied to development only with corrected SHA-256 `5B88FFC389F8EC6F0CD2A7C6A6215B5203077770FFF742C02F87D168D796D179` (the first approved file failed transactionally at a CASE expression and was superseded). `202612200004_phase05_service_outcomes.sql` is also applied; SHA-256 `48A489B3BFCCB7D0B5664A39EFB5913345536CE824340F92EA04A72E6A33FAC3`. Read-only postflight verified ten financial tables with RLS/AAL2 owner policies, the intended restricted grants, postgres-owned fixed-search-path RPCs, append-only outcome history, no direct table write grants, and unchanged synthetic administrator role counts. The final CLI dry run reported no pending migrations. These facts apply only to the named development project; production acceptance is not granted.

## Phase 06 private document design (local migration, remote application pending)

Migration `202612200005_phase06_private_documents.sql` is the local Phase 06.2 remediation candidate. It defines `client_documents` with composite `(client_id, owner_id)` integrity, opaque path, reservation UUID, category, filename, allowlisted MIME, bounded size, SHA-256, upload state, and archive state. RLS is owner/admin scoped and AAL2-restrictive; clients receive SELECT only. Reservation is idempotent by `(owner_id, request_id)`; retry reuses the reservation, storage insert remains non-upsert, and finalization locks the metadata row. The trusted finalizer validates bucket, exact owner/id path, storage owner, client-owner association, object size/MIME metadata, checksum format, and state. It is executable by `service_role` only; the Edge Function verifies the user JWT, admin role and AAL2 before inspecting bytes and calling it. A trigger records controlled lifecycle metadata; cleanup request and confirmed completion have separate audit events. Audit metadata excludes filename/path/checksum/content. Accepted files remain archive-only. Incomplete uploads may be marked failed after 24 hours and removed only through the Storage API after a one-hour post-failure grace period. The migration and Edge Function remain local and unapplied/undeployed.

`validate-client-document` uses the service role only inside the Supabase Edge Function to read an owner-scoped private object, checks Storage metadata and actual PDF/JPEG/PNG signatures, enforces 25 MiB, computes SHA-256, then invokes the service-only finalizer. No file is sent to an external service. It buffers up to 25 MiB and uses WebCrypto; behavior under the Edge Function CPU limit still requires a supported runtime benchmark. Signature checks are not malware detection. Production remains blocked on an approved scanning/incident strategy and operational tests.

The Phase 06.1 preflight found no remote Storage buckets/objects/policies or proposed-name conflicts. Phase 06.2 corrects the metadata and recovery findings and moves finalization behind server-side validation. Revised migration SHA-256 is `A0E91A5FB416F1D5F2A2DCB5A64C625D36D1660994BAF3E5B01A106D87E19AB3`. Remote repeat preflight was blocked because this session's Supabase CLI profile lacks an access token. No remote mutation is authorized by this local remediation.

Owner later verified from local PowerShell that migrations 001–004 are present in local and remote history and that the read-only dry run lists only 005 pending. This verifies migration state only; it does not verify the new schema, Storage policies, Edge Function runtime, or document security behavior. Migration 005 remains unapplied by request.

## Phase 06 local document design update (2026-12-20)

The local 005 candidate now also defines owner-scoped custom document categories, editable descriptive/date metadata, client avatar links, and soft-removable document associations to client service items, expenses, and payments. Category, association and avatar rows use RLS plus restrictive AAL2 policies; direct authenticated table writes are not granted. RPCs validate current admin/AAL2, owner/client membership and available/validated document state. Client photos remain ordinary validated private JPEG/PNG documents; changing or removing the avatar link does not delete accepted file content. The Storage bucket remains private with the 25 MiB per-object ceiling and PDF/JPEG/PNG allowlist.

The Files tab provides local preview, download, print, categorization, search/filter/sort, archive/restore and capacity estimate controls. It does not yet provide immutable document version groups or an attached-file listing from each service/finance detail view. No claim of live authorization or compatibility is made until migration 005 is approved and applied and API/browser acceptance passes. Updated migration SHA-256: `656F5FC7DC60801265B47BFBB1A0BDAA980C5C5BEF22319396B3135FB73038BF`.

### Phase 06.1 remote development state and corrective migration

Migration `202612200005_phase06_private_documents.sql` is applied only to `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`), and remote history/dry-run show it applied/up to date. Post-apply catalog checks verified expected document relations/RLS, private bucket and policies, composite ownership relationships, fixed-search-path routines, and restricted function/table grants.

Live synthetic API acceptance found that `reserve_client_document` computes the object path from `v_id` but the original insert omitted the `id` column, so the table default generated a different UUID. The validator's exact owner/id/path guard consequently rejects new reservations. This is a migration 005 defect. Do not edit or reapply 005. Corrective migration `202612200006_phase06_document_path_integrity.sql` is prepared locally: it writes `v_id` explicitly, rejects inconsistent reservation paths, and marks previously mismatched incomplete reservations failed without deleting objects. It is unapplied and needs distinct approval.

### Phase 06.1 applied-state note (2026-12-21)

The owner confirmed 202612200006_phase06_document_path_integrity.sql is applied on archiveflow-dev; local and remote migration history match through migration 006. Migration 006 keeps reservation UUID and object path consistent and rejects legacy mismatches without deleting rows or Storage objects. Read-only inventory found 15 failed mismatched legacy reservations and 9 path-consistent uploading reservations; none are available or archived. Sixteen private Storage objects occupy 400 bytes by stored object metadata, with no object lacking a document row or owner mismatch. Three uploading rows have no object. These are synthetic artifacts; do not remove them without explicit owner approval and the audited recovery path.

### Phase 06.1 deployment note (2026-12-21)

The approved Edge Function-only deployment changed no schema or migration state. validate-client-document is active at version 3 with JWT verification enabled. The database remains at migration 006 per owner-confirmed history. Runtime uploads and document lifecycle checks remain unverified until the synthetic Auth/API environment is reachable.

## Phase 06.2 current acceptance state (2026-12-21)

Superseding earlier historical checkpoints: owner-confirmed migration history is through 006, and no migration was applied in this acceptance pass. Association writes/removals were exercised through guarded RPCs for services, expenses, and payments; document archive/restore preserved active associations. The owner-scoped database metadata sum is 26,239,930 bytes across 127 rows, not a provider Storage usage figure. Physical bucket inventory and orphan reconciliation remain outstanding; accepted synthetic objects were retained.
