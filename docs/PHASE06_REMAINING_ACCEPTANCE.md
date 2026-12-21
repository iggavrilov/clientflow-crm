# Phase 06 final acceptance record

Updated 2026-12-21 after the Phase 06.3 synthetic regression run. Migration 006 remains owner-applied; this run applied no migration, changed no remote policy/function, and deleted no Storage object.

## Acceptance results

| Area | Result | Evidence and limits |
| --- | --- | --- |
| Document API/security | PASS | `npm run test:security-api`: 4 files, 9 tests. Existing synthetic Phase 02/04/05 regressions and Phase 06 authorization, owner/client isolation, association, audit, archive, retry/idempotency, finalization and replacement/deletion checks passed. |
| Document browser workflows | PASS | `npm run test:e2e:documents`: 3 tests. Upload/preview/print/download/archive, photo replacement/removal with retained files, row-level service/expense/payment attach-detach and reload persistence, and Files/service/finance accessibility/responsive checks passed. |
| Security browser | PASS | `npm run test:e2e:security`: 1 synthetic administrator TOTP/AAL2/session/protected-route/logout test passed. |
| Finance browser | PASS | `npm run test:e2e:finance`: 1 test passed, including accessibility and viewports. |
| Backend-disabled browser | PASS | `npm run test:e2e`: 1 login/accessibility test passed without backend configuration. |
| Local code checks | PASS | ESLint, TypeScript typecheck, Vitest (6 files / 35 tests), production build and `git diff --check` passed. Wrangler emitted its existing non-fatal log-path permission warning; build completed. |
| Secret scan | PASS | Gitleaks 8.30.1 verified against its published Windows archive SHA-256; all Git refs scanned (45 commits), zero findings. Working-tree diff scan reported zero findings; only line-ending warnings were emitted. |
| pgTAP | BLOCKED | Docker is prohibited and no approved local PostgreSQL/pgTAP runtime is available. Authenticated API coverage is not equivalent to pgTAP. |

## Synthetic Storage reconciliation

The latest read-only API inventory, scoped to the two approved synthetic administrators and limited by ordinary Storage RLS, reported 198 metadata rows / 26,264,016 recorded bytes: 114 available, 27 archived, 42 uploading, and 15 failed. It saw 114 available objects / 26,251,278 bytes; zero available metadata rows lacked an object, zero non-available/orphan objects were visible, and there were zero available size or MIME mismatches. There were 15 quarantined legacy path mismatches, all failed, and zero unexpected path mismatches. The API cannot enumerate archived/incomplete objects by design.

A prior successful read-only SQL inventory (before the latest browser-created synthetic records) reported 188 metadata rows / 26,260,418 bytes, 164 physical objects / 26,258,418 bytes, zero object-without-metadata rows, and 24 metadata rows without an object. It found 26 archived objects and 31 objects attached to incomplete records. Twenty-two size/MIME mismatches were confined to failed/uploading fixtures; none were available or downloadable. The 15 legacy path mismatches were failed/quarantined. These figures are a historical snapshot, not the current full physical total.

A fresh privileged SQL inventory could not be repeated: the current Supabase CLI process has no access token in its execution environment. No login, token creation, credential reset or password prompt was attempted. Project-wide provider usage and remaining quota are **UNKNOWN**. Do not infer them from client metadata or RLS-visible object totals. No objects were cleaned up.

## Performance and security limits

- The retained synthetic 25 MiB (26,214,400 byte) PDF was re-downloaded and SHA-256 verified. This run measured 1,417 ms download and 74 ms local hashing. The validator was not reinvoked because the idempotent fixture was already available, so this run's validation duration is unavailable. Edge CPU and memory are not exposed by the client test.
- The API rejects a 25 MiB + 1 byte reservation and verifies that no row persists. A separate live direct-object oversized transfer was not attempted; the configured bucket limit is 25 MiB and unnecessary large transfer/bypass testing was avoided.
- Concurrent finalization and repeated-request idempotency passed. Upload racing stale cleanup remains **BLOCKED**: safely reaching the 24-hour stale threshold requires waiting for a naturally stale synthetic reservation; actual cleanup removes an object and is not authorized here. No timestamp backdating or cleanup was done.
- The 60-second signed URL remains usable until expiry after archive; new download authorization is denied. Signature validation and SHA-256 do not detect malware or safely sanitize active PDF content.

## Required isolated stale-cleanup test

Use a dedicated synthetic administrator/client and a small synthetic file. Create a fresh reservation and object through the normal API, then allow the reservation to cross its configured stale threshold naturally. In a separately approved test window, run normal upload/finalization concurrently with the supported cleanup operation using only that fixture. Verify the row lock/state transition, object hash and status before/after, audit entries, owner/path checks, and that available/archived objects are never removed. Cleanup of the failed fixture requires separate explicit approval. Until this race is demonstrated safely, retain the development security blocker.

## Production-only gates

Keep production **NO-GO** for malware/unsafe-PDF handling, owner-specific MFA and recovery, independent database/Storage backup and restore, retention and authorized cleanup, provider capacity monitoring, incident/privacy review, and pgTAP in a permitted environment. No paid scanner or external file transfer is approved.

## Decisions

- Phase 06 covered workflows are accepted; final Phase 06.3 development acceptance is **NO-GO** solely because upload-versus-stale-cleanup concurrency is still unverified.
- Phase 07 development readiness is **NO-GO** until that security race is safely tested or separately resolved and accepted.
- Production readiness is **NO-GO** for the production-only gates above.
