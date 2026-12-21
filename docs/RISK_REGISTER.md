# Risk register

| ID | Risk | Likelihood / impact | Mitigation | Owner / trigger |
|---|---|---|---|---|
| R1 | Cloudflare Next adapter incompatibility or beta regressions | Medium / High | Phase 02 representative compatibility spike; pin versions only after evidence; maintain conventional Node alternative | Project owner; before framework lock-in |
| R2 | Free Supabase project pauses or exceeds quotas | High / High | Synthetic dev first; monitor quotas; independent exports; production cost/reliability gate | Owner; before production data |
| R3 | Loss of database/files or cloud account | Medium / Critical | Encrypted independent backups, offline copy, restore drills, account recovery | Owner; before real data |
| R4 | Unauthorized access to client records or private documents | Medium / Critical | MFA, Access, server authorization, RLS, private buckets, negative tests, short-lived links | Owner; every release |
| R5 | Demo or preview leaks production data/credentials | Low / Critical | Separate projects/secrets/storage, synthetic-only seed, CI isolation, bypass tests | Owner; before public demo |
| R6 | Financial balances or profit are wrong due to rounding/FX | Medium / High | Exact arithmetic, immutable ledger, rate snapshots, reconciliation tests | Owner; before financial MVP |
| R7 | Public intake spam, replay, loss, or duplicate inquiries | Medium / High | Turnstile server verification, rate limits, idempotency, retry policy, staged cutover and rollback | Owner; before integration |
| R8 | Privacy obligations or cross-border processing are misunderstood | Medium / Critical | Data minimization, vendor/region review, retention and notice, qualified legal review | Owner; before real data |
| R9 | Scope and maintenance exceed single-owner capacity | High / Medium | Prioritized MVP, small modules, avoid unnecessary dependencies, staged releases | Owner; each milestone |
| R10 | Vendor pricing/free quota changes invalidate zero-cost target | Medium / High | Recheck costs before activation; alerts/quotas; exportable Postgres and object manifest | Owner; quarterly and before deploy |
| R11 | Project grants or Auth settings permit public signup/anonymous access | Medium / Critical | Verify Data API, automatic grants, signup, MFA; explicit-grant migration and direct API deny tests | Owner; before any account/data |
| R12 | AAL1 session or frontend allowlist bypass reaches CRM data | Medium / Critical | RLS `is_admin()` enforces `aal2` and protected profile role; verify direct PostgREST requests | Owner; after migration |

| R13 | A signed download URL issued before archive remains usable until its one-minute expiration | Low / High | Keep the short TTL; block new authorization after archive; review link leakage and expiry before production | Owner; before production acceptance |
| R14 | Database metadata byte sums do not equal provider object usage and may miss orphans | Medium / High | Obtain a permitted provider-level quota monitor and audited reconciliation procedure; do not delete during tests | Owner; before production data |
