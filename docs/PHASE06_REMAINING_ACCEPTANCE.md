# Phase 06 remaining acceptance

Phase 06.2 is accepted for the covered synthetic workflows. The checks below remain open and must be completed or explicitly accepted before Phase 07 readiness is reconsidered. This document does not authorize remote mutations, cleanup, a migration, or a function deployment.

## Covered and accepted scenarios

The recorded development acceptance includes PDF/JPEG/JPG/PNG lifecycle checks, synthetic download-hash checks, Files-workspace association attach/detach and reload, multiple selection, sequential upload, drag/drop, per-file progress, interrupted retry, archive/restore, photo replacement/removal, accessibility and responsive checks. A 25 MiB synthetic PDF completed validation and round-trip hash checks; one accepted 25 MiB object remains retained under archive-only policy. Signed-link expiry and the bounded validity of a link created before archival were exercised. See the Phase 06.2 final run in [`TEST_STRATEGY.md`](TEST_STRATEGY.md).

## Remaining development acceptance

| Check | Current status | Exit evidence |
| --- | --- | --- |
| Upload-versus-stale-cleanup race | NOT ACCEPTED | Synthetic concurrent upload/finalization and stale incomplete cleanup test. Prove cleanup cannot delete or invalidate an in-flight upload, cannot cross owner boundaries, and never deletes accepted/archived objects. Do not backdate records or perform cleanup without separate approval. |
| Physical Storage reconciliation | NOT ACCEPTED | Read-only inventory of object IDs/paths/status/owner against document metadata and provider-reported usage. Record orphan/missing-object counts and actual consumption. Prepare cleanup proposals only; delete nothing without separate approval. |
| Service-row attachment UI | PARTIAL | In the service detail/row controls, attach and detach a synthetic document, reload, verify association, audit history, and cross-client/owner denial. Files-manager/API association CRUD does not substitute for testing this UI surface. |
| Expense-row attachment UI | PARTIAL | Repeat attach/detach, reload, audit, and cross-client/owner checks from the expense interface. |
| Payment-row attachment UI | PARTIAL | Repeat attach/detach, reload, audit, and cross-client/owner checks from the payment interface. |
| Maximum-size Edge resource benchmark | PARTIAL | Existing 25 MiB functional round trip passed an under-60-second assertion. Record repeatable transfer/hash duration and observable CPU/memory/resource metrics, if the platform exposes them, without uploading another 25 MiB object unless needed and approved. |
| pgTAP | BLOCKED | Docker remains prohibited/unavailable. Do not install Docker. Run only if an owner-approved permitted database test environment becomes available. |

## Production readiness items (separate from development acceptance)

- Malware detection and unsafe PDF handling strategy. Signature/size validation is not malware detection.
- Owner-specific MFA and password recovery verification.
- Independent database and private Storage backups with tested restore.
- Retention and authorized cleanup procedures, including audit requirements.
- Provider-level Storage capacity monitoring and orphan reconciliation.
- Incident response and privacy review.
- pgTAP execution in a permitted environment.

## Safe execution rules

- Use synthetic data and existing approved test accounts only. Never use the owner's personal administrator account for destructive tests.
- Keep RLS, AAL2, ownership isolation, append-only audit controls, and archive-only retention unchanged.
- Do not delete existing Storage objects or create new large fixtures unnecessarily.
- Request separate approval before any database migration, policy change, Edge Function deployment, Storage cleanup, or other remote mutation.
- Report each item as PASS, FAIL, PARTIAL, BLOCKED, or NOT RUN with actual evidence; do not infer a pass from an incomplete run.
