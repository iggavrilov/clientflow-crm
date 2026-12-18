# Repository instructions

- Source code, docs, and tests use English. Product UI defaults to Russian with English and Romanian translations planned.
- Use synthetic data only. Never include credentials, real client data, confidential files, or production backups.
- Keep production and demo infrastructure, databases, storage, credentials, and deployments isolated.
- Validate server-side authorization and input; frontend route hiding is not access control.
- Use integer minor units or exact decimal arithmetic for money; never binary floating point.
- Prefer small, typed modules and dependencies with a clear need. Document architecture decisions in `docs/DECISION_LOG.md`.
- Do not connect cloud accounts, deploy resources, edit the public website, or change Cloudflare configuration as part of local development.
- Run only checks requested by the user or phase acceptance criteria. Report checks actually run.
