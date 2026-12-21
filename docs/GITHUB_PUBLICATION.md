# GitHub publication readiness

## Proposed publication metadata

- Product: **ClientFlow CRM** (short name: **ClientFlow**)
- Tagline: **Clients. Services. Documents. Finance.**
- Repository name: `clientflow-crm`
- Package: `clientflow-web`
- Initial release target: `v0.6.0-alpha`
- Description: `Open-source, client-centric CRM for managing clients, cases, services, documents, and finances. Built with React, TypeScript, Supabase, and Playwright.`

No Git remote is configured in this local checkout. The local repository path remains `C:\ArchiveFlowCRM`. No GitHub repository was created, and no code or release was pushed.

## Private backup commands (gated)

Do not run these until the historical secret/author metadata findings below have been remediated and rescanned, GitHub authentication is available, and the owner explicitly approves the create/push. These commands are for PowerShell and do not force-push or overwrite an existing repository:

```powershell
$ghUser = gh api user --jq .login
if (-not $ghUser) { throw "Authenticate with gh auth login first." }
gh repo view "$ghUser/clientflow-crm" --json name,isPrivate,url
```

If `gh repo view` confirms no repository exists under the authenticated owner, create it as private and attach the remote:

```powershell
gh repo create "$ghUser/clientflow-crm" --private --source . --remote origin --description "Open-source, client-centric CRM for managing clients, cases, services, documents, and finances. Built with React, TypeScript, Supabase, and Playwright."
```

Then, only after explicit owner approval, perform an ordinary non-force first push:

```powershell
git push --set-upstream origin main
```

If the repository already exists, stop and inspect its owner, visibility, and contents. Never use `--push` with creation, `--force`, or repository deletion to work around an existing repository.

## Repository security audit — blocked

- Gitleaks **8.30.0** was downloaded from the [official release](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.0), checked against its official SHA-256 manifest, and run with full redaction. The 38-commit history at audit start has one `generic-api-key` finding in `docs/SECURITY.md`, introduced at commit `ca3f009d4d4b821d0a060cb47abee00a5be403f8`, line 143. The token-like value has been redacted from the current file, but remains in prior Git history. Treat it as potentially sensitive until its owner/type/validity are verified. **No push is allowed yet.**
- Git commit metadata contains the same non-GitHub-noreply author email in all 38 commits. Its exact value is intentionally omitted. This is identifying information and should be replaced with an approved privacy-safe identity before any upload.
- The current working directory scan found 11 credential-shaped matches in ignored `.env.local` / `.env.test.local`, generated `dist`, or Playwright browser files; **zero findings are in tracked files**. These local files are ignored and must remain out of commits. The report is redacted and stored in the local temporary directory, outside the repository. The current docs finding was removed from the working tree after the initial scan; full-history findings remain as described above.
- A history scrub will rewrite all commit IDs. Preserve an encrypted local backup, use `git filter-repo` or an equivalent reviewed rewrite to remove the historical token and normalize author/committer identities, then run Gitleaks against the rewritten full history and working tree. Determine whether any real credential is involved; if valid or previously active, revoke/rotate it through its provider. Do not paste its value into chat or a report. Do not push until this remediation and rescan pass.
- GitHub CLI 2.86.0 is installed but not authenticated in this environment. The username and account-scoped repository existence check are therefore BLOCKED. Do not provide a token in chat; authenticate locally with `gh auth login` when ready for the approved private-backup step.

## Publication blockers and checks

1. **License is unset.** The README must not grant reuse rights implicitly. Select and add a license before describing the code as legally open-source or publishing a public release.
2. **Name clearance is unresolved.** Public search found existing ClientFlow/ClientFlow CRM products, including [ClientFlow CRM for real estate](https://www.clientflowcrm.com/), a [ClientFlow platform for Australian SMBs](https://clientflow.com.au/), and a public GitHub repository already named [`clientflow-crm`](https://github.com/NOMANMUNEER/clientflow-crm). See the dated [candidate scan](NAMING_RESEARCH.md) for all eight proposed names. A repository slug can exist under different owners, but discoverability and confusion are real risks.
3. A public web search surfaced a historical CLIENTFLOW registration record, but this is not an authoritative current-status determination. The [USPTO Trademark Search system](https://tmsearch.uspto.gov/) says its database includes applied-for and registered marks; complete clearance must include relevant goods/services, territories, similar marks, and current status. Check the relevant national and regional registries and obtain qualified advice before public branding or commercial use.
4. Verify the requested slug under the intended GitHub owner immediately before creating the repository. The local checkout has no origin remote, so the intended owner/namespace is not configured here.
5. Before public release, clear the history-scrub blockers above, perform a clean-clone CI run, review GitHub Actions permissions/dependency pinning, and complete the license inventory in [`DEPENDENCY_LICENSE_REVIEW.md`](DEPENDENCY_LICENSE_REVIEW.md). CI covers install, lint, typecheck, unit tests, build, and backend-disabled Playwright; authenticated integration suites require separately managed synthetic secrets and are not part of public CI.
6. Establish repository settings after creation: default branch protection, issue and vulnerability reporting, security contact/advisory handling, release signing/provenance policy, and a changelog policy. No public repository settings were changed in this task.

## Release preparation

The local package version is set to `0.6.0-alpha`. `v0.6.0-alpha` is the proposed first public tag; it has not been created. A draft is in [`CHANGELOG.md`](../CHANGELOG.md). Before tagging, revalidate all release notes and clearly list known limitations. Do not represent development acceptance as production readiness.

## Compatibility identifiers retained

The rebrand changes user-facing product identity and package metadata only. Keep these identifiers until separately designed and approved compatibility changes exist:

- Local checkout path: `C:\ArchiveFlowCRM`.
- Supabase development project: `archiveflow-dev`, project reference `eoqmuzqqjwxdnhyewaba`, and its existing URL/environment variable names.
- Applied migration filenames/content, schema/database identifiers, policies, functions, authentication accounts, and secrets.
- Private Storage bucket `archiveflow-private-documents` and its policy identifiers.
- Local Wrangler project name `archiveflow-crm-local`, Supabase local `project_id`, existing `archiveflow-*` browser event/local-storage keys, and historical synthetic account email domains.
- Existing decision and phase acceptance records. These describe the historical ArchiveFlow project and are intentionally preserved.

Do not perform a global search-and-replace over SQL, migrations, test fixtures, database objects, remote resources, or the Git history.
