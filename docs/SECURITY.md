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

The owner authorized only the Free Supabase project `archiveflow-dev`. The owner reports that the Auth health endpoint returns HTTP 200 with the correct publishable key, the Data API is enabled, automatic grants are disabled, email authentication is enabled, anonymous sign-ins are disabled, TOTP MFA and Enhanced MFA Security are enabled, and `pg_policies` currently has zero rows in `public`. The migration has not been applied. The owner also reports 348 packages installed, 349 audited, zero vulnerabilities, a present lockfile, and `npm install-scripts ls` passing. No service-role key is used by the frontend.

The migration in `apps/web/supabase/migrations/202612180001_core_auth.sql` now defines composite owner foreign keys, restrictive AAL2 policies, explicit table grants, database generated status history and audits, update timestamps, and archive-only client deletion. SECURITY DEFINER functions use an empty search path, are owned by `postgres`, and have execution revoked from API roles except `is_admin()` for authenticated. Audit metadata contains only identifiers/status values/contact kind and is append-only, including a truncate trigger. Profiles are provisioned from Auth users and existing Auth users are backfilled without changing administrator flags. Email uniqueness is case-insensitive.

### Required pre-apply checks and safe application

The following still require owner verification in `archiveflow-dev` before applying anything: public signup restriction, Site URL/allowed redirect URLs, and the complete existing public object inventory. Zero public policies does not prove that no table, function, trigger, or conflicting object exists. No migration has been applied by this session.

1. In **Authentication → Providers → Email**, verify **Allow new users to sign up** is disabled. Keep email/password sign-in enabled.
2. In **Authentication → URL Configuration**, verify the Site URL and allowed redirect URLs are intentional. Add `http://127.0.0.1:5173` if that is the local password-reset origin in use. Do not add broad wildcard redirects.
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
4. Only after the owner has reviewed the inventory and settings, apply this migration through the Supabase CLI migration runner, which runs each migration transactionally. Confirm the CLI is linked to `archiveflow-dev`; run `supabase migration list --remote` and `supabase db push --dry-run --remote`. Continue only if the dry run targets the expected project and lists exactly `202612180001_core_auth.sql` with no other pending migrations. The actual apply command is `supabase db push --remote`, and it must wait for owner approval in a later phase. Do not paste this file into SQL Editor or run it as raw SQL. On any migration error, stop and inspect; do not repair migration history or rerun blindly. This phase has not applied it.
5. After a successful apply, run the verification queries in [Database design](DATABASE_DESIGN.md#post-migration-verification). Confirm all expected policies, grants, constraints, triggers, and zero authenticated write privileges on audit/history. Stop if results differ.
6. In **Authentication → Users**, create the owner account directly; never enable public signup for provisioning. Enroll a verified TOTP factor. Promote only that owner through SQL Editor, substituting the actual UUID and exact email:

   ```sql
   update public.profiles
   set is_admin = true, updated_at = now()
   where id = 'OWNER-AUTH-UUID'
     and lower(email) = lower('OWNER-EMAIL')
     and is_admin = false;
   ```

   Confirm exactly one row changed. Never share passwords, TOTP seeds, or recovery codes. The SQL role must be `postgres`; the database guard rejects administrator-flag changes made through API roles.
7. Run database tests only against a disposable local Supabase stack (`npm run test:security-db`). Run API tests against a dedicated synthetic test setup with local-only `.env.test.local` variables as documented in [Test strategy](TEST_STRATEGY.md#phase-0241-security-validation). These tests create synthetic rows; never point them at production/customer data.

No production deployment, DNS change, additional project, or migration execution is authorized in this phase. Do not continue to Phase 03 without explicit approval.
