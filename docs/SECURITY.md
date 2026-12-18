# Security

Security is a release gate. Phase 01 defines controls; it does not implement production security.

## Trust boundaries and controls

- Single owner: disable public signup; provision owner deliberately; require MFA and strong recovery controls. Cloudflare Access is an outer gate, not the application authorization layer.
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
