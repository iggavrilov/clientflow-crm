# Privacy and data protection

The planned CRM handles directly identifying contact details and potentially sensitive family history, civil records, identity documents, powers of attorney, and payment evidence. Collect only what the service requires; restrict fields and access; establish a lawful purpose, notice, retention schedule, deletion process, processor terms, incident process, and data-subject request workflow before real data is entered.

Moldova has its own personal-data regime and EU GDPR may apply depending on the business, data subjects, and processing context. Applicable law, cross-border transfer rules, lawful basis, controller/processor roles, and any special-category treatment require qualified legal review. This document is not a legal determination and does not claim compliance.

Use synthetic data in development, tests, screenshots, demos, and GitHub. Do not use real archive documents. Minimize telemetry and redact logs. Encrypt transport and backups; define access, retention, deletion, and vendor-region policy. A public demo must use fictional data only and must not expose production metadata, identifiers, files, or backups.

Phase 06's local Files implementation is limited to synthetic data. It stores original filenames as document metadata (so users must not place unnecessary personal details in filenames), checks types/signatures in the browser, and uses a private bucket with AAL2-gated signed retrieval. Browser validation is bypassable; malware scanning/server-side byte inspection, lawful basis and notice, retention/deletion, incident handling, and provider-region review are not complete. Do not upload real identity, civil, family, or financial documents.
