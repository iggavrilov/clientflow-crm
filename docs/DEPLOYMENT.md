# Deployment

No deployment or account setup is authorized in Phase 01. Future target: private `crm.arhivmoldova.md`; separate public synthetic `demo.arhivmoldova.md`; existing public site remains unchanged. Both app environments need separate Supabase projects, storage, credentials, CI secrets, and backup locations.

Cloudflare Workers with vinext is a candidate but beta; OpenNext is an alternative with current Next 15/16 support. Phase 02 must build representative auth, route handler, server rendering, database connection, file authorization, and session flows in a local/preview proof, examine feature compatibility and Worker limits, and select one adapter before committing manifests. Cloudflare Pages is for static Next export; it is not the default full-stack Next runtime. Alternative: conventional Node hosting is more mature but may violate EUR 0/month.

Protect CRM with Cloudflare Access and MFA plus app authorization; test provider subdomains, preview URLs, and direct origin routes. Demo has no production network credentials. Use protected CI secrets, branch checks, migrations reviewed independently, staging synthetic data, and rollback to previous app/schema-compatible version. Never deploy migrations that irreversibly drop data without verified backups.

Website form migration is a separate project with rollback documented in [website integration](WEBSITE_INTEGRATION.md). No domain, DNS, Cloudflare setting, or current form is changed here.
