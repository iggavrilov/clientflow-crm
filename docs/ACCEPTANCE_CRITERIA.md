# Phase 01 acceptance criteria

- [x] Requirements, architecture, data model, security, privacy, backup, integration, cost, QA, and roadmap documents created.
- [x] ER diagram, application/security/data-flow diagrams and risk register included.
- [x] MVP, future scope, backlog priorities, milestones, and acceptance expectations recorded.
- [x] Initial local app structure present; package/deployment versions deferred pending compatibility proof.
- [x] No customer data, paid service, external account, remote repository, deployment, website or cloud configuration used/changed.
- [ ] Generated application build/lint/type checks pass. Scaffold has no installed dependencies, so these checks are blocked until reviewed dependencies are selected.
- [x] Phase 02 was explicitly authorized by the owner.
- [ ] Reproducible install/build/lint/type/test/runtime checks remain blocked by npm registry DNS and missing Docker/Supabase CLI. See Phase 02 final report in project handoff.

## Phase 02.4 status

- [x] Local Supabase URL and publishable key configured in ignored `.env.local`; example contains blanks only.
- [x] Frontend allowlist removed as an authorization boundary; RLS design requires admin profile and MFA AAL2.
- [x] Owner confirmed Data API enabled, automatic grants disabled, email auth enabled, anonymous sign-ins disabled, TOTP enabled, and Enhanced MFA Security enabled.
- [ ] Verify public signup is disabled and Site URL/redirect allowlist are correct in Dashboard.
- [ ] Review the full existing public object inventory before migration.
- [ ] Apply migration and inspect resulting schema/grants/RLS in archiveflow-dev.
- [ ] Provision owner and synthetic non-admin users; verify TOTP and recovery.
- [ ] Execute anonymous/non-admin/admin direct REST and RLS tests.
- [x] Owner confirmed Auth health returns HTTP 200 using the correct publishable key.
- [ ] Run database and API security suites after applying the migration to a disposable synthetic test database.
