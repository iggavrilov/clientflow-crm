# Decision log

## 2026-12-18 — Phase 01 baseline

- **Proposed:** strict TypeScript, Next.js App Router/React, Tailwind, selective shadcn/ui; Postgres/Supabase; private object storage; Playwright/Vitest/axe-core; ESLint/Prettier; GitHub Actions.
- **Decision status:** provisional pending Phase 02 compatibility and cost proof. Do not freeze exact package versions or activate services yet.
- **Cloudflare:** vinext is Cloudflare's current recommendation for new Next.js Workers apps but is beta; OpenNext is established and supports Next 15/16. Proof representative app features before choosing. Static Pages means static export trade-offs.
- **Supabase:** candidate for ease and standard Postgres portability. Free tier limits and inactivity pause/no automatic backups make it unsuitable as an unqualified durable production promise.
- **Money:** integer minor units or exact decimal only; no floating point.
- **Isolation:** production and demo use independent projects, storage, credentials and backups.
- **Consequences:** no cloud account, GitHub remote, domain, deployment, or external service was created. Revisit all current pricing and framework support at implementation time.

## 2026-12-18 — Phase 02 framework choice

- **Selected candidate:** React + Vite + TypeScript SPA using Cloudflare's official Vite plugin / Workers Static Assets and Supabase Auth/Postgres with RLS. CRM has no SEO requirement.
- **Rejected for now:** Next.js + vinext (beta) and Next.js + OpenNext (unneeded SSR adapter complexity). Revisit with a concrete server-rendering requirement.
- **Security:** Supabase RLS is authoritative; client-side allowlist and routes are only UX gates. No demo bypass. Do not configure production until server-side policies and MFA are operational.
- **Status:** install and runtime verification are blocked by npm DNS failure; Docker and Supabase CLI are absent, so local migration/RLS tests remain blocked.
