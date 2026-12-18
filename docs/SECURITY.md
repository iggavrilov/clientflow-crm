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

The owner authorized only the `archiveflow-dev` Free project. Its URL and supplied publishable key are in ignored `apps/web/.env.local`; no secret/service-role key is used. Read-only Auth health and REST root requests both returned `401 Invalid API key`; confirm the key in Dashboard → Project Settings → API Keys and replace the local value if needed. No migration was applied. Data API, automatic grants, signup, and MFA settings still require dashboard verification.

### Required owner dashboard actions

In `archiveflow-dev` only:

1. Under **Project Settings → API / Data API**, confirm Data API is enabled and automatic API grants are disabled; the migration uses explicit grants.
2. Under **Authentication → Providers → Email**, disable new user signups. Keep email/password sign-in enabled.
3. Under **Authentication → Multi-Factor Authentication**, enable TOTP and require AAL2 for application access.
4. In **SQL Editor**, inspect the schema and migration list, then run `apps/web/supabase/migrations/202612180001_core_auth.sql` as-is. Stop if any relation/policy already exists or SQL reports an error; do not drop/replace existing objects.
5. Under **Authentication → Users**, create the owner account directly; do not enable public signup. Use a strong unique password, then enroll an authenticator from the local login screen.
6. Copy the owner's Auth UUID from Users. In SQL Editor substitute the actual UUID and email in this statement:

   ```sql
   update public.profiles
   set is_admin = true, updated_at = now()
   where id = 'OWNER-AUTH-UUID'
     and email = 'OWNER-EMAIL'
     and is_admin = false;
   ```

   Verify exactly one row changed. Never share passwords or recovery codes in chat.
7. Keep registration disabled. Create a separate synthetic non-admin account only if needed for negative RLS tests; do not grant it admin.

After these steps, report settings and migration results (not credentials). The local password reset redirect must allow `http://127.0.0.1:5173`.
