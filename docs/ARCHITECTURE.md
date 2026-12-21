# ClientFlow CRM Architecture

## Selected Phase 02 direction

React + Vite + strict TypeScript single-page application with Cloudflare's official Vite plugin and Workers Static Assets as deployment candidate; Supabase Auth/Postgres/Storage. The CRM has no SEO requirement, so client rendering avoids a Next.js runtime adapter. Database RLS is the authoritative data boundary. Browser-side route checks only improve UX. The browser uses a publishable key and user JWT; service-role credentials are never included. RLS checks both admin profile and MFA AAL2.

ClientFlow is positioned for service-based businesses generally. Archival research and document services are its initial real-world workflow, not an architectural restriction. The present workspace remains single-owner and administrator-only; product positioning does not change the deployed authorization model.

The official Cloudflare Vite plugin supports React SPA assets and optional Worker APIs, running locally in workerd. Its checked peer range accepts Vite 6.1/7 and Wrangler 4.52+. Next.js vinext is beta; OpenNext supports Next 15/16. Neither SSR nor SEO is needed here, so React + Vite is the lower-complexity candidate. Local Worker build and app startup were verified; `Request.cf` metadata falls back to a placeholder when external DNS is unavailable.

```mermaid
flowchart LR
  Owner[Owner browser] -->|Access gate + MFA| Edge[Cloudflare edge / Worker]
  Edge --> SPA[React + Vite SPA]
  SPA --> Auth[Supabase Auth]
  SPA -->|anon key + user JWT, RLS enforced| DB[(Supabase Postgres + RLS)]
  SPA -->|user JWT + short-lived authorized signed URL| Store[Private object storage]
  Demo[Public demo app] --> DemoDB[(Separate synthetic DB)]
  Demo -. no trust or shared secrets .-> DB
```

## Phase 06 private document flow

The client Files tab uses the browser's authenticated Supabase client only. A narrow postgres-owned RPC reserves metadata after administrator/AAL2 and client-owner checks. The file is uploaded under an opaque owner/document key to the private `archiveflow-private-documents` bucket; the `storage.objects` policies require both AAL2 and a matching owner-scoped metadata row. A finalization RPC checks the uploaded object before making it visible. Download first records an audited authorization, then the browser requests a one-minute signed link. Archive changes metadata access state without deleting the object. No service-role key or public bucket is used. This design still lacks a server-side malware scanner and byte-signature validation; browser signature checks do not protect against a direct API client.

## Data flow

Browser → validated request → authenticated server session → authorization policy → transaction/database or private storage → redacted audit event → response. Website intake later uses a dedicated Worker and restricted insert-only path; it must not use an exposed service key. See [website integration](WEBSITE_INTEGRATION.md).

## Alternatives

- Supabase-hosted Postgres/Auth/Storage: lowest operational burden and natural Postgres portability, but free projects pause after one inactive week, have quota limits, no automatic backups, and limited file storage. Production suitability requires reliable independent backups and a tested recovery plan.
- Self-hosted Postgres on a local machine: no service fee but availability, security, power/network, and backup burden conflict with computer independence.
- Next.js + vinext/OpenNext: viable if server rendering becomes necessary; beta or adapter compatibility risk adds no current business value.
- Cloudflare Vite plugin + React: selected candidate, stable documented route with locally emulated Worker runtime and low framework overhead.
- Next.js on a conventional Node host: mature runtime but dependable hosting may exceed EUR 0/month.
- Cloudflare R2: optional later for larger object archives; no adoption until pricing, free quotas, lifecycle, and migration behavior are reviewed.

No service is created or activated in this phase. See [decisions](DECISION_LOG.md) and [costs](COST_ANALYSIS.md).
