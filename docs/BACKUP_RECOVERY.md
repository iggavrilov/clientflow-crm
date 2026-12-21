# Backup and recovery

Free managed tiers do not provide a sufficient assumption of durable recovery. Supabase Free currently has no automatic backups; its inactive projects may pause. Before production, maintain encrypted, independent database and document exports in a destination outside both the provider account and GitHub. At EUR 0 this may require owner-managed encrypted offline copies, with availability and operational burden explicitly accepted.

## Planned policy (confirm in production readiness)

- Database: scheduled logical dump plus periodic manual export; encrypt client-side using a managed/recoverable key; retain daily 7, weekly 5, monthly 12 generations only if storage and operational capacity permit.
- Files: export private objects with metadata/checksum manifest; encrypt independently; preserve version relationships and deletion state.
- Configuration: version safe IaC/configuration and migration files; secrets are separately backed up in an encrypted password manager/recovery mechanism, never Git.
- Keep at least one copy offline or in an independent account/provider. Do not place backups in the source account alone.
- Test quarterly restore into an isolated empty environment; verify counts, checksums, relationships, RLS, application login, and file authorization. Record recovery time and data-loss window.

## Recovery sequence

1. Revoke compromised credentials and isolate affected environment.
2. Provision a clean isolated database/storage account and rotate secrets.
3. Restore schema/migrations, database snapshot, and file objects plus manifest.
4. Verify integrity, RLS, access controls, synthetic smoke checks, and audit continuity.
5. Repoint only after authorization and restore review; preserve compromised environment for investigation as appropriate.

Document RPO/RTO with the owner before production. Practice provider migration using standard Postgres dumps and object manifests. A no-cost destination is not guaranteed: storage, bandwidth, encryption, and manual effort may create future costs.

Phase 06.1 migrations and the private document bucket are applied to the development project only. This does not provide a production backup. Before production use, define an encrypted object export and checksum manifest, include archived objects and metadata, and test restore of both rows and files with RLS/signed-link checks. No production bucket or production deployment is approved.

## Phase 06.2 development evidence and production gate

The development target now has an applied private-document schema and validated synthetic document workflows. Current tests confirm file SHA-256 for PDF/JPG/JPEG/PNG downloads, one 25 MiB accepted object, association persistence, signed-link expiry and archive behavior. One-minute signed links issued before archival are not revoked by archival and may work until expiry.

A 2026-12-21 read-only synthetic metadata sum is 26,239,930 recorded bytes across 127 rows. This is not exact physical bucket usage and does not count orphan Storage objects or prove every row has an object. No cleanup was performed. The CLI-based catalog query was blocked by a local Supabase telemetry file permission error; no credentials were requested.

Before production, require a permitted, independently verified database and private-object export/restore drill, checksum manifest, exact provider quota/usage monitor, retention and audited cleanup procedure, and incident/privacy response review. These are production requirements, not claims of current capability.
