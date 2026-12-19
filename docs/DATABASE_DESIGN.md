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

The migration has not been applied remotely. Before applying it, inspect the target catalog and history, review the migration diff, run it in a disposable local Supabase stack with the security suite, and obtain owner approval. Never use `db reset` against `archiveflow-dev`. Phase 03 API acceptance that depends on the new columns/RPCs is blocked until an approved migration is applied and verified.

## Phase 03 client and request workflows (2026-12-19)

- Client records extend the existing `clients` table. Generated stable references/search vectors and normalized contact duplicate candidates avoid a parallel client model. Duplicate matches require human judgment; ambiguous records are never merged automatically.
- Incoming requests continue to use `leads` and automatic `lead_status_history`. Database RPCs atomically create a new client with contacts plus request, or convert an eligible request into active engagement. Full order creation remains a later milestone.
- The dashboard shows only metrics supported by the implemented client/request tables; order/payment metrics remain explicitly unavailable.
- The additive migration `202612190001_phase03_clients_inquiries.sql` is local and unapplied. It must be approved and applied separately before the app can use its added fields/RPCs against `archiveflow-dev`; remote migration application is never automatic.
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
