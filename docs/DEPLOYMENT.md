# Deployment and environment isolation

No production deployment is approved. The existing `archiveflow-dev` project is development-only and must never be reused as a public demo or production backend. The public website, DNS, and current form configuration remain independent.

## Independent deployment preparation

The application is a Vite React SPA with the Cloudflare Vite/Workers plugin. A future environment must use a separately provisioned Supabase project, private Storage bucket, Auth settings, backups, logs, and credentials. Do not point a preview, public demo, or production deployment at the owner's private development project.

1. Create an isolated Supabase project for that environment and apply only migrations approved for it after checksum, schema, dry-run, and security preflight.
2. Configure `VITE_APP_ENV=production`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY` as build-time browser settings. The publishable key is expected to be visible in client code; RLS/AAL2 must enforce access. Never set service-role or `sb_secret_` values in Vite variables, build args, browser assets, or screenshots.
3. Keep `VITE_DEMO_AUTH=false`. Do not add a client-side authentication bypass for demos.
4. Build with `npm ci` and `npm run build`; deploy `dist/worker` and `dist/client` only to a separately reviewed Cloudflare Worker environment. Verify JWT enforcement and every route against the intended project after deployment.
5. Deploy `validate-client-document` only after source/dependency review and separate approval. Keep JWT verification enabled. Do not use external document scanning without explicit privacy and cost approval.
6. Separate CI checks from private integration tests. Public CI runs typecheck, lint, unit tests, build, and the backend-disabled login/accessibility smoke test with no Supabase secrets.
7. Before enabling real data, establish independent database and Storage backups, tested restore, retention/cleanup process, provider capacity monitoring, incident response, privacy/legal review, and production MFA/recovery acceptance.

Private backup, public demo, and production remain distinct environments. Cloudflare account settings, DNS, the public site, Supabase resources, and existing migrations are not changed by this document.
