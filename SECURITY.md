# Private project security policy

ClientFlow CRM is development-stage software. Production use is not approved.

## Reporting a vulnerability

Do not report security vulnerabilities in public issues or pull requests. This repository is private and public reporting is suspended. Contact the repository owner privately using the verified contact method listed on the repository profile. Do not include credentials or sensitive client information in the report.

Reports should describe affected commit/version, impact, reproducible steps using synthetic data, and a suggested mitigation when practical. Do not test against the private Supabase project, real accounts, or customer data without written authorization.

## Supported versions

The reviewed private repository head is the active development baseline. There is no public release or public support commitment.

## Security boundaries

The browser must use only a Supabase publishable key. Database RLS, AAL2, server-side validation, ownership checks, and append-only audit controls are security boundaries; hiding a route in the UI is not. See [`docs/SECURITY.md`](docs/SECURITY.md) for detailed historical acceptance and current limitations.
