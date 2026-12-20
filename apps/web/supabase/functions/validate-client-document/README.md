# Document validation function

This function is the only application path that can finalize a document. It requires Supabase's standard `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` function secrets. Keep the service role key in the Supabase Function secret store; never add it to `.env`, frontend configuration, or Git.

Set `DOCUMENT_ALLOWED_ORIGINS` to the exact development app origins before deployment. Requests without an `Origin` header are accepted only with a valid bearer JWT; browser requests with an origin must match the allowlist. Supabase JWT verification is enabled in `config.toml`.

The function validates the caller JWT with Auth, verifies AAL2 from the verified token claims, and reads the current administrator profile and document reservation through that same user-scoped client so the existing RLS and grants are enforced. The service-role client is created only after those checks and is used for private Storage metadata/download operations and the service-only database finalizer. It downloads at most 25 MiB into memory, checks Storage metadata and PDF/JPEG/PNG signatures, computes SHA-256, then calls the service-only finalizer. It does not run malware scanning and must not be treated as antivirus. Measure the maximum-size path against the Edge Function CPU/memory limits before using real documents.
