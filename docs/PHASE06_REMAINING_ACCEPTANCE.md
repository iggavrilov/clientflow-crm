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

## Phase 06.4 fixture and concurrency preparation (2026-12-21)

Five small valid synthetic PDFs were reserved and uploaded through the normal AAL2 owner path on `archiveflow-dev`. The selected client is the existing synthetic finance test client owned by synthetic `qa-admin@archiveflow.example`. All five rows are still `uploading`, with `sha256 = null`; Storage upload success and each original file SHA-256 are recorded in [`phase064-stale-cleanup.json`](../apps/web/supabase/tests/fixtures/phase064-stale-cleanup.json). The generated test never ran validation, expiry, cleanup, or deletion.

| Scenario | Document ID | Request ID | Exact Storage path | Bytes | Original SHA-256 |
| --- | --- | --- | ---: | ---: | --- |
| Retry first vs stale expiry | `29ab17ca-2d39-45c0-a37e-83cdbd93cc6b` | `48bcdb50-56b5-4883-98d8-645c521478a8` | `dd05cf2c-8a7f-443b-b4be-41a363201924/29ab17ca-2d39-45c0-a37e-83cdbd93cc6b/content` | 625 | `0927919975c1005fde7e842582096d5c8b4dd0467d73d66f38109d2040b1c225` |
| Validation/finalization vs stale expiry | `0cbb9eb0-0e00-4032-8565-8096a7940d4c` | `43b10cbc-aedb-423b-968a-581847f0c8bc` | `dd05cf2c-8a7f-443b-b4be-41a363201924/0cbb9eb0-0e00-4032-8565-8096a7940d4c/content` | 627 | `a6652f1b75d1537096c0ffecd945ce44c5aba3750531627cfe30e0dd796b4cf1` |
| Cleanup vs upload/retry | `cdf668c7-3985-4313-a056-3dcbe905e6e1` | `44d02ceb-c974-4d2f-b480-33d12fc72bd0` | `dd05cf2c-8a7f-443b-b4be-41a363201924/cdf668c7-3985-4313-a056-3dcbe905e6e1/content` | 618 | `33b8fd982c378e9922c79caf3f195cefa1bd1559a70f1364029665147b517b56` |
| Concurrent cleanup and validator | `e45c1d57-4fcc-432f-b9fd-d6d00a0a921c` | `ed78d424-f6ef-4de8-9766-1a66ed22516f` | `dd05cf2c-8a7f-443b-b4be-41a363201924/e45c1d57-4fcc-432f-b9fd-d6d00a0a921c/content` | 626 | `6d1db5ea452c247fc0dfafcde36b64e836e199d908dfcd8d2d7cf8a5e90cabe6` |
| Cleanup first, old/fresh retry | `9d363711-48e0-497f-b156-780a5919dd90` | `89f67166-5c41-496a-90cf-4095e093d159` | `dd05cf2c-8a7f-443b-b4be-41a363201924/9d363711-48e0-497f-b156-780a5919dd90/content` | 629 | `dd3f2b5cb0fc0dac7eafa56f2cec2128f007a2d6da0d57a60dab7da1d37ab740` |

All five initial DB `created_at` / `updated_at` values are between `2026-12-21 21:56:48.228664` and `21:56:51.087028` Moldova time (UTC+02:00). Each exact timestamp is in the manifest.

- The stale expiry/retry race uses the strict `updated_at < now() - 24 hours` check. Earliest safe start for the first fixture is **2026-12-22 21:56:49.228 Moldova time**; for all five fixtures together, wait until **2026-12-22 21:56:53.087 Moldova time**.
- The Storage DELETE policy and cleanup audit additionally require `updated_at < now() - 1 hour`. If expiry marks a fixture failed at its earliest stale boundary, earliest deletion eligibility for the first fixture is **2026-12-22 22:56:50.228 Moldova time**; for all three cleanup-designated fixtures together, wait until **2026-12-22 22:56:53.087 Moldova time**. These are strictly-after cutoffs with a one-second safety margin. If expiry runs later, add one hour plus one second to its actual `updated_at` time.

### Prepared tests and deletion scope

`phase064.stale-cleanup.api.test.ts` has a read-only baseline test plus barrier-synchronized concurrent calls. Stale-race tests require `PHASE064_RUN_STALE_RACES=true`. Deletion tests additionally require `PHASE064_CLEANUP_APPROVED_IDS` to contain the exact approved IDs; the flag is absent by default. No destructive test was run.

At the natural 24-hour boundary, the owner can run `node scripts/phase064-mark-stale-fixtures-failed.mjs` from `C:\ArchiveFlowCRM\apps\web`. It verifies the exact three cleanup fixture IDs, owner/client/path, AAL2, and natural `created_at`/`updated_at` age before calling only `expire_stale_client_document_upload`; it records each server `updated_at` in the manifest and never calls Storage remove. Do this no earlier than the relevant fixture cutoff. The script must finish before calculating the one-hour cooldown; use its recorded timestamps.

- Retry/expiry and validation/finalization/expiry use the first two fixtures. Expected deletion count: **0**. Available wins must retain the object and match its recorded SHA-256; expiry wins leave the object inaccessible in `failed` state. No cleanup call is made.
- Cleanup/upload/retry uses the third fixture. The approved cleanup scope is at most its exact path; expected deletion count: **1** when the cleanup operation wins. The test rejects unrelated returned paths and verifies the failed row/completion RPC.
- Two cleanup calls racing validation use the fourth fixture. Expected aggregate deletion count: **1**. Validation/finalization must fail once the row is failed; repeated cleanup must not delete anything else.
- Cleanup-first/retry uses the fifth fixture. Expected deletion count is **1** on first cleanup and **0** on repeat. Reuse of the expired request ID must fail. One deterministic fresh request ID is reserved in the manifest for checking that a new request receives a different document ID/path; it creates metadata only and uploads no object.
- Maximum planned deletion is **3 small objects / 1,873 bytes**, exactly the three cleanup-designated paths above. Fixtures 1 and 2 must not be deleted. No available, archived, or unrelated object is an eligible target.

Before a later separately approved run, verify each approved row is failed, its owner/path still matches the manifest, its creation and update cutoffs have passed, and the exact Storage object exists. Afterward verify the three metadata rows remain failed, no accepted/archived row changed, expected object removals are exact, cleanup completion audit exists, and a read-only physical inventory shows no unrelated deletion.

After separate approval for exactly the three IDs above and once the manifest's cooldown timestamps have elapsed, the prepared API suite can be run from `C:\ArchiveFlowCRM\apps\web` with:

```powershell
$env:PHASE064_RUN_STALE_RACES = 'true'
$env:PHASE064_CLEANUP_APPROVED_IDS = 'cdf668c7-3985-4313-a056-3dcbe905e6e1,e45c1d57-4fcc-432f-b9fd-d6d00a0a921c,9d363711-48e0-497f-b156-780a5919dd90'
npm run test:security-api -- supabase/tests/api/phase064.stale-cleanup.api.test.ts
```

### Two-stage owner runbook (December 22, 2026, Moldova time)

Run from PowerShell in `C:\ArchiveFlowCRM\apps\web`. Keep existing ignored `SUPABASE_TEST_*` settings. No credential should be copied into a command or output. The fixture preparation script is limited to the exact three cleanup-approved IDs and transitions only naturally stale `uploading` rows to `failed`; it never deletes Storage objects.

**Stage A — 22:00, expiry plus non-destructive races.** By 22:00 all five prepared rows have naturally crossed the 24-hour expiry threshold. First make sure the cleanup gate is absent and run the exact-ID expiry preflight/transition:

```powershell
Set-Location C:\ArchiveFlowCRM\apps\web
Remove-Item Env:PHASE064_CLEANUP_APPROVED_IDS -ErrorAction SilentlyContinue
npx supabase db query --linked --file supabase/tests/queries/phase064_read_only_reconciliation.sql
node scripts/phase064-mark-stale-fixtures-failed.mjs
```

Before the script call, confirm the read-only output has all five exact fixture rows `uploading`, correct owner/client/request/path values, and a physical object for each. The script must report only the three manifest IDs as `failed`, with `storageDeleted: false`, and write their actual post-transition `updated_at` values and eligibility times into the manifest. Stop if it reports an identity/path/status mismatch, missing synthetic AAL2 setup, or any other error. Run only the two zero-deletion races for fixtures 1 and 2:

```powershell
$env:PHASE064_RUN_STALE_RACES = 'true'
npm run test:security-api -- supabase/tests/api/phase064.stale-cleanup.api.test.ts -t 'retry-first|server validation'
Remove-Item Env:PHASE064_RUN_STALE_RACES -ErrorAction SilentlyContinue
```

Expected: two tests pass; no Storage object is deleted. The first fixture remains `uploading` or becomes `failed`; the second becomes `available` with the recorded PDF SHA-256 or `failed` and inaccessible. Stop if either test fails. Stage A does not set `PHASE064_CLEANUP_APPROVED_IDS`.

**Stage B — approximately 23:05, only after actual cooldown.** Do not rely on the planned clock time alone. Before setting the destructive gate, inspect the manifest's three `cleanupEligibleAfterExpiryUtc` values and run this read-only linked SQL inventory:

```powershell
npx supabase db query --linked --file supabase/tests/queries/phase064_read_only_reconciliation.sql
```

Proceed only if all three approved rows still match their exact manifest owner, client, request and Storage path; are `failed`; have `created_at` older than 24 hours and `updated_at` older than one hour plus the script's one-second eligibility margin; and each exact object exists. Confirm no unrelated, available or archived row/object is a target. Abort on any difference. The approved maximum is exactly **3 objects / 1,873 bytes**. Then run only the three destructive scenario names with the exact allowlist:

```powershell
$env:PHASE064_RUN_STALE_RACES = 'true'
$env:PHASE064_CLEANUP_APPROVED_IDS = 'cdf668c7-3985-4313-a056-3dcbe905e6e1,e45c1d57-4fcc-432f-b9fd-d6d00a0a921c,9d363711-48e0-497f-b156-780a5919dd90'
npm run test:security-api -- supabase/tests/api/phase064.stale-cleanup.api.test.ts -t 'races one approved cleanup|races concurrent cleanup|cleans only the approved cleanup-first'
```

Expected: three tests pass, physical deletion count is exactly one per approved scenario (at most 3 total), and repeat cleanup returns zero. Run the read-only reconciliation query again and verify only those exact three paths disappeared, their metadata remains failed, completion audits exist, and fixtures 1 and 2 plus every available/archived/unrelated object are unchanged. Clear the test gates afterward. If any assertion or preflight differs, stop; do not retry or widen the allowlist.

### Cleanup cooldown workflow remediation

The migration's `client_documents_touch_updated_at` trigger updates `updated_at` when stale expiry changes an `uploading` row to `failed`. The same request's subsequent audit/delete path requires the new timestamp to be older than one hour. The client now treats expiry and physical cleanup as separate steps: it expires the stale reservation, rereads the RLS-scoped row, and reports the exact next eligible time without calling the cleanup audit RPC or Storage DELETE while the cooldown is active. A later click rechecks the server row and proceeds only after the one-hour threshold plus a five-second client-clock safety margin. The database remains authoritative and can still reject a request if its clock disagrees. Repeated expiry is idempotent; the cleanup flow remains guarded by existing owner/AAL2 checks, Storage RLS and audit RPCs. No schema, policy, Edge Function or remote change was made.

Deterministic coverage is in `src/features/documents/cleanup-cooldown.test.ts`: before, at, and after the strict one-hour boundary; the added safety margin; malformed timestamps; and localized pending status. The authenticated document Playwright flow also checks that the recovery action is present after a synthetic interrupted upload. Natural stale expiry and physical deletion tests remain gated until the prepared fixtures are naturally eligible and their exact approved-scope preflight passes. No fixtures were recreated or changed for this remediation.

Local verification on 2026-12-21: Vitest **PASS (7 files, 38 tests)**; ESLint **PASS**; TypeScript typecheck **PASS**; production build **PASS** (Wrangler logged a sandbox `EPERM` trying to create a debug log outside the workspace, then completed both worker and client builds); `git diff --check` **PASS**. Gitleaks **BLOCKED** in this execution because its executable is not installed or on PATH; no secret scan is claimed for this remediation commit. Authenticated document Playwright and remote stale/concurrency tests were not run; the browser flow depends on remote synthetic Auth and fixture-changing acceptance operations, and the stale tests must wait for natural eligibility. The five prepared reservation/object fixtures and their manifest remain unchanged.

### Owner-side read-only reconciliation and Edge metrics

The prepared aggregate/per-fixture query is [`phase064_read_only_reconciliation.sql`](../apps/web/supabase/tests/queries/phase064_read_only_reconciliation.sql). Run from local PowerShell with the existing CLI login:

```powershell
Set-Location C:\ArchiveFlowCRM\apps\web
$env:SUPABASE_HOME = 'C:\Users\Lenovo\.supabase'
$env:SUPABASE_TELEMETRY_DISABLED = '1'
npx supabase db query --remote=eoqmuzqqjwxdnhyewaba --read-only --file supabase/tests/queries/phase064_read_only_reconciliation.sql
if ($LASTEXITCODE -ne 0) { throw 'Read-only synthetic Storage reconciliation failed.' }
```

Supabase's hosted Edge Function Metrics view exposes execution time, CPU and memory; invocation logs expose per-call execution duration. These project metrics require owner Dashboard access, unavailable to this execution. See [Edge Function metrics/logging](https://supabase.com/docs/guides/functions/logging) and [resource usage](https://supabase.com/kb/troubleshooting/edge-function-monitoring-resource-usage). No function was deployed or changed.

Direct server-side rejection of an over-limit object was not live-tested. The database reservation and browser checks have prior coverage; a conclusive Storage-layer test would require sending a fresh >25 MiB request, so it is deferred to avoid another large transfer. pgTAP remains BLOCKED without Docker.
