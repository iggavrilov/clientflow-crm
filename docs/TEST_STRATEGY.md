# Test strategy

All fixtures and seed data are synthetic. English test names, reports, and documentation.

## Phase 02.1 execution status

Vitest and Playwright/axe-core configurations exist, but no checks executed because dependency installation and lockfile generation are blocked. Configured tests are not passing tests. Supabase RLS tests require local or separately approved synthetic infrastructure; none has been provisioned.

| Layer | Focus |
|---|---|
| Unit | validation, state transitions, locale formatting, permissions, exact money/FX/balance calculations |
| Integration | service/repository transactions, auth boundaries, audit behavior, private storage signing |
| API | valid/invalid inputs, auth, rate limits, idempotency, pagination, error redaction |
| Database | migrations, constraints, RLS allowed/denied matrices, append-only histories, backups/restores |
| E2E | inquiry-to-order, archive/restore, payments/refunds, tasks, private document access |
| Security | OWASP-oriented checks, CSRF, injection, session/MFA, alternate URLs, demo/production isolation |
| Accessibility | axe-core scans, keyboard flows, labels, focus, contrast, language and screen-reader semantics |
| Responsive | mobile/tablet/desktop key workflows |
| Resilience | quota/outage handling, export/import, account-loss and provider migration drills |

Playwright for browser flows, Vitest for unit/integration where suitable, axe-core for automated accessibility, API/DB-specific assertions, ESLint and TypeScript checks, and GitHub Actions for CI. CI must not have production secrets. Tests explicitly verify unauthorized users cannot read, mutate, enumerate, or download; demo cannot access production; public API can only submit validated inquiries; private documents cannot be reached through public URLs. Establish coverage thresholds after baseline rather than optimizing a vanity percentage.
