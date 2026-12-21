# Private GitHub Actions CI

## Workflow

The private repository runs `.github/workflows/ci.yml` on pushes and pull requests. The job runs in `apps/web`, uses Node.js 22, installs from the lockfile with `npm ci`, then runs lint, typecheck, Vitest, production build, installs Chromium, and runs the backend-disabled Playwright smoke test.

The workflow sets empty Supabase browser variables and `VITE_DEMO_AUTH=false`. It has no Supabase credentials, repository secrets, or database connectivity. The production build is therefore exercised with backend-disabled development configuration; production-specific required-configuration and demo-auth rules are covered by deterministic unit tests.

## Security and resource controls

- `permissions: contents: read`; checkout has `persist-credentials: false`.
- Supabase integration tests are not part of public/private CI and do not run against `archiveflow-dev`.
- `npm ci` uses `apps/web/package-lock.json`; the npm cache is keyed by that lockfile.
- Concurrency cancels superseded jobs on the same ref. A 20-minute job timeout prevents stuck runners.
- Playwright installs only Chromium for the backend-disabled smoke test.

The workflow uses official `actions/checkout@v7` and `actions/setup-node@v7` releases, which use the supported Node 24 action runtime; the application itself remains on Node.js 22. See the [checkout releases](https://github.com/actions/checkout/releases) and [setup-node releases](https://github.com/actions/setup-node/releases).

On a local machine with Chrome installed but without the Playwright browser bundle, the UI smoke test can use that browser without changing CI configuration:

```powershell
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm run test:e2e
```

## Environment configuration tests

`src/security/config-core.ts` is a pure resolver that receives explicit values. Unit tests use synthetic values and cover missing configuration, valid synthetic configuration, malformed or partial configuration, rejected secret keys, backend-disabled mode, and fail-closed production behavior. They do not import developer `.env.local` or `.env.test.local` values. Runtime configuration still validates the actual Vite environment at application startup.

The initial CI failure came from the old `config.test.ts` importing runtime Vite configuration and asserting that a Supabase URL and publishable key were present. CI correctly has neither, so the URL parse assertion received an empty string. The application’s production checks were not the cause. The configuration resolver is now tested with explicit synthetic inputs, while CI explicitly selects a backend-disabled environment and auth remains unavailable without a configured backend.

## Local validation record

The remediation was checked on Windows with Node.js 22 in a temporary Git-index snapshot that excluded ignored `.env.local` and `.env.test.local` files. `npm ci` completed with 0 reported vulnerabilities; lint and typecheck passed; Vitest passed (6 files, 35 tests); the production build passed; and the backend-disabled Playwright smoke test passed (1 test). The local Chromium download was blocked by DNS for `cdn.playwright.dev`, so the smoke test used the installed Chrome executable; GitHub Actions installs its own Chromium. The build emitted a non-fatal Wrangler log-file permission warning in the local sandbox.

Gitleaks v8.30.0 was downloaded from the official release, its archive checksum was verified against the release checksum file, and the verified temporary binary scanned all reachable Git history (`--all`, 43 commits) and the clean-checkout snapshot. Both scans passed with zero findings. `git diff --check` passed.

After commit `a461f35`, the complete-history Gitleaks scan was repeated across all reachable refs and passed with zero findings across 44 commits. The owner confirmed GitHub Actions run `50826365749` for `a461f35` succeeded in 1 minute 16 seconds. All workflow steps passed, including Vitest, production build, Chromium installation, and Playwright E2E. Local `main` matches `origin/main` at `a461f35`.

## Checking a run

From the existing authenticated local PowerShell session:

```powershell
gh run list --repo 'iggavrilov/clientflow-crm' --branch main --limit 10 --json databaseId,status,conclusion,workflowName,url
gh run watch <run-id> --repo iggavrilov/clientflow-crm --exit-status
```
