# Security policy

ClientFlow CRM is development-stage software. Production use is not approved.

## Reporting a vulnerability

Do not report security vulnerabilities in public issues or pull requests. After this repository is published, maintainers should enable GitHub private vulnerability reporting and Security Advisories. Until those settings are active, contact the repository owner privately using the verified contact method listed on the repository profile. Do not include credentials or sensitive client information in the report.

Reports should describe affected commit/version, impact, reproducible steps using synthetic data, and a suggested mitigation when practical. Do not test against the private Supabase project, real accounts, or customer data without written authorization.

## Supported versions

Before the first release, only the reviewed repository head is expected to receive security fixes. The support policy must be updated with the first published release.

## Security boundaries

The browser must use only a Supabase publishable key. Database RLS, AAL2, server-side validation, ownership checks, and append-only audit controls are security boundaries; hiding a route in the UI is not. See [`docs/SECURITY.md`](docs/SECURITY.md) for detailed historical acceptance and current limitations.
