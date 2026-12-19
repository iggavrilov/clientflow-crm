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

The owner authorized only the Free Supabase project `archiveflow-dev` (`eoqmuzqqjwxdnhyewaba`). The owner reports that the Auth health endpoint returns HTTP 200 with the correct publishable key, the Data API is enabled, automatic grants are disabled, email authentication is enabled, anonymous sign-ins are disabled, TOTP MFA and Enhanced MFA Security are enabled, and `pg_policies` currently has zero rows in `public`. The migration has not been applied. The owner also reports 348 packages installed, 349 audited, zero vulnerabilities, a present lockfile, and `npm install-scripts ls` passing. No service-role key is used by the frontend.

Phase 02.6 local checks: Node.js 22.21.1, npm 10.9.4, and npx 10.9.4 are available. Owner-approved exact `supabase@3.7.0` is installed as an `apps/web` devDependency; `npx supabase --version` returns `3.7.0`. npm installed four packages and reported zero vulnerabilities. `.env.local` exists, its URL reference matches `eoqmuzqqjwxdnhyewaba`, and its key has the `sb_publishable_` prefix; the value was not printed. Auth health returned HTTP 200 and the public Auth settings endpoint returned HTTP 200 with `disable_signup=true`; the endpoint did not return Site URL/redirect values. The owner confirms Dashboard URL settings. The Supabase host and npm registry initially failed DNS from the restricted shell; approved network checks succeeded (npm registry PONG and Auth health HTTP 200). No DNS settings were changed. CLI target/link reference was verified as `eoqmuzqqjwxdnhyewaba`.

Read-only remote preflight on 2026-12-19: CLI migration history showed local migration `202612180001` absent remotely; `db push --dry-run` listed exactly `202612180001_core_auth.sql`, with `dryRun=true`. No apply was run. A CLI `db query --read-only` inventory returned zero public relations, indexes, routines, triggers, policies, constraints, and table grants. `anon` and `authenticated` both have `USAGE` on schema `public`; no public tables currently exist. The CLI identified the target as project `archiveflow-dev` / ref `eoqmuzqqjwxdnhyewaba` and printed environment label `production`; the project name/ref matched. Ask the owner to confirm that label against the Dashboard before any future application. Docker is unavailable, `.env.test.local` is absent. No migration or administrator account was created.

The migration in `apps/web/supabase/migrations/202612180001_core_auth.sql` now defines composite owner foreign keys, restrictive AAL2 policies, explicit table grants, database generated status history and audits, update timestamps, and archive-only client deletion. SECURITY DEFINER functions use an empty search path, are owned by `postgres`, and have execution revoked from API roles except `is_admin()` for authenticated. Audit metadata contains only identifiers/status values/contact kind and is append-only, including a truncate trigger. Profiles are provisioned from Auth users and existing Auth users are backfilled without changing administrator flags. Email uniqueness is case-insensitive.

### Required pre-apply checks and safe application

The owner has confirmed the Dashboard Auth and URL configuration settings. The exact configured Site URL and redirect entries were not exposed to this session; the application requires the local origin described below for local password reset. The full existing public object inventory and migration history still need verification. Zero public policies does not prove that no table, function, trigger, or conflicting object exists. No migration has been applied by this session.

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
4. After the owner has reviewed the inventory, use Supabase CLI v3 with explicit project checks. Node.js 20 or later is required; this machine has Node 22.21.1. The reproducible project-local pin is `supabase@3.7.0`. It has been installed after owner approval. Do not install globally. CLI authentication is owner-only: create a scoped personal access token in the Supabase Dashboard with the read-only project settings/API key access needed by CLI linking, then run `npx supabase login --no-browser` in the local terminal and enter the token only at its prompt. Never put a token in chat, a command argument, Git, or a log. The CLI stores it locally. Linking is local metadata only; before linking, verify the supplied target reference `eoqmuzqqjwxdnhyewaba` matches the project URL/reference. Then use `npx supabase link --project-ref eoqmuzqqjwxdnhyewaba`, read `apps/web/supabase/.temp/project-ref`, and confirm the value matches exactly. Enter the database password only at the CLI’s interactive prompt if requested.

   With the target verified, run the read-only checks using v3’s `--remote` target flag:

   ```powershell
   npx supabase migration list --remote=eoqmuzqqjwxdnhyewaba
   npx supabase db push --dry-run --remote=eoqmuzqqjwxdnhyewaba
   ```

   Continue only if history and dry-run output show exactly `202612180001_core_auth.sql` pending, no other pending migration, and target `archiveflow-dev`. Stop on any mismatch. The actual apply command is `npx supabase db push --remote`; it is not authorized in Phase 02.6. Do not paste this file into SQL Editor or run it as raw SQL. This phase has not applied it.
5. After a successful apply, run the verification queries in [Database design](DATABASE_DESIGN.md#post-migration-verification). Confirm all expected policies, grants, constraints, triggers, and zero authenticated write privileges on audit/history. Stop if results differ.
6. After migration approval and successful post-migration checks, create the owner in **Authentication → Users → Add user**; public signup stays disabled. Use the owner’s real email and a unique strong password, entered only in Dashboard. The Auth trigger creates a profile with `is_admin=false`. Copy its UUID, then verify SQL Editor runs as `postgres` with `select current_user;`. Promote only this owner, substituting the actual UUID and exact email:

   ```sql
   update public.profiles
   set is_admin = true, updated_at = now()
   where id = 'OWNER-AUTH-UUID'
     and lower(email) = lower('OWNER-EMAIL')
     and is_admin = false;
   ```

   Confirm exactly one row was returned with `is_admin=true`. The SQL role must be `postgres`; the database guard rejects administrator-flag changes made through API roles. Then open the app at `http://127.0.0.1:5173`, sign in, choose **Настроить или подтвердить MFA**, scan the TOTP QR code in the owner’s authenticator, enter the current six-digit code, and confirm the administrator workspace opens. If the owner already has a verified TOTP factor, the same control challenges that factor. Sign out and stop if AAL2 verification or administrator authorization fails. Never share passwords, TOTP seeds, or recovery codes.
7. Run database tests only against a disposable local Supabase stack (`npm run test:security-db`). Run API tests against a dedicated synthetic test setup with local-only `.env.test.local` variables as documented in [Test strategy](TEST_STRATEGY.md#phase-0241-security-validation). These tests create synthetic rows; never point them at production/customer data.

No production deployment, DNS change, additional project, or remote migration application is authorized in this phase. Read-only migration history and dry-run checks are authorized. Do not continue to Phase 03 without explicit approval.
