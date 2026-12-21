# GitHub publication readiness

## Proposed publication metadata

- Product: **ClientFlow CRM** (short name: **ClientFlow**)
- Tagline: **Clients. Services. Documents. Finance.**
- Repository name: `clientflow-crm`
- Package: `clientflow-web`
- Initial release target: `v0.6.0-alpha`
- Description: `Open-source, client-centric CRM for managing clients, cases, services, documents, and finances. Built with React, TypeScript, Supabase, and Playwright.`

The owner created [iggavrilov/clientflow-crm](https://github.com/iggavrilov/clientflow-crm), initialized it with one README commit on `main`, and is setting visibility to private. The execution environment cannot access the owner's authenticated GitHub CLI session, so privacy and the remote initial commit have not been independently verified here. No `origin` remote is configured and no project code has been pushed. Local checkout remains `C:\ArchiveFlowCRM`.

## Private first-push procedure (owner-side PowerShell)

The local history rewrite and full-history Gitleaks scan passed. The owner has authorized the first push only after the following checks pass. Use the existing authenticated PowerShell session; no new login is required. Stop if the repository is not private, contains unexpected commits/files, the local tree is dirty, or any command fails.

```powershell
$ErrorActionPreference = 'Stop'
Set-Location 'C:\ArchiveFlowCRM'

$repoJson = gh repo view 'iggavrilov/clientflow-crm' --json name,isPrivate,url
if ($LASTEXITCODE -ne 0) { throw 'Could not verify repository details; do not upload.' }
$repoInfo = $repoJson | ConvertFrom-Json
if ($repoInfo.name -ne 'clientflow-crm' -or $repoInfo.isPrivate -ne $true) { throw 'Repository privacy verification failed; do not upload.' }

if ((git branch --show-current) -ne 'main') { throw 'Unexpected local branch.' }
$rewrittenBase = '6fc3552'
git merge-base --is-ancestor $rewrittenBase main
if ($LASTEXITCODE -ne 0) { throw 'Remediated local history is not an ancestor of main.' }
if (@(git status --porcelain).Count -ne 0) { throw 'Local working tree is not clean.' }

$gitleaks = Join-Path $env:LOCALAPPDATA 'Temp\clientflow-gitleaks-audit-v8300\gitleaks.exe'
if (-not (Test-Path -LiteralPath $gitleaks)) { throw 'The verified Gitleaks binary is unavailable.' }
& $gitleaks git --redact --log-level error .
if ($LASTEXITCODE -ne 0) { throw 'Final full-history Gitleaks scan failed.' }

$expectedOrigin = 'https://github.com/iggavrilov/clientflow-crm.git'
$existingRemotes = @(git remote)
if (@($existingRemotes | Where-Object { $_ -ne 'origin' }).Count -gt 0) { throw 'Unexpected Git remote exists.' }
if ($existingRemotes -contains 'origin') {
  $currentOrigin = git remote get-url origin
  if ($currentOrigin -ne $expectedOrigin) { throw 'origin already points somewhere unexpected.' }
} else {
  git remote add origin $expectedOrigin
  if ($LASTEXITCODE -ne 0) { throw 'Could not configure origin.' }
}

git fetch origin main
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect remote main.' }
$remoteFiles = @(git ls-tree -r --name-only origin/main)
$remoteCommitCount = [int](git rev-list --count origin/main)
if ($remoteCommitCount -ne 1 -or $remoteFiles.Count -ne 1 -or $remoteFiles[0] -ne 'README.md') {
  throw 'Remote differs from the expected one-commit README initialization; stop for review.'
}

$localHead = git rev-parse main
$remoteHead = git rev-parse origin/main
git merge --allow-unrelated-histories --no-commit --no-ff origin/main
$mergeCode = $LASTEXITCODE
if ($mergeCode -gt 1) { throw 'Unrelated-history merge failed unexpectedly.' }
$conflicts = @(git diff --name-only --diff-filter=U)
if (@($conflicts | Where-Object { $_ -ne 'README.md' }).Count -gt 0) { throw 'Unexpected merge conflict; stop for review.' }
git checkout $localHead -- README.md
if ($LASTEXITCODE -ne 0) { throw 'Could not retain the professional local README.' }
git commit -m 'chore: reconcile initial GitHub repository history'
if ($LASTEXITCODE -ne 0) { throw 'Merge commit failed.' }
$parentsLine = git rev-list --parents -n 1 HEAD
$parents = $parentsLine -split '\s+'
if ($parents -notcontains $localHead -or $parents -notcontains $remoteHead) { throw 'Merge parents do not preserve both histories.' }

# First upload: ordinary fast-forward push, never force.
git push --set-upstream origin main
if ($LASTEXITCODE -ne 0) { throw 'First push failed.' }

git fetch origin main
if ($LASTEXITCODE -ne 0) { throw 'Could not verify remote HEAD.' }
if ((git rev-parse main) -ne (git rev-parse origin/main)) { throw 'Local and remote HEAD differ.' }

$runs = gh run list --repo 'iggavrilov/clientflow-crm' --branch main --limit 5 --json databaseId,status,conclusion,workflowName,url | ConvertFrom-Json
$runs | Format-Table workflowName,status,conclusion,url -AutoSize
```

After the workflow appears, wait for the latest CI run with `gh run watch <run-id> --repo iggavrilov/clientflow-crm --exit-status`. The procedure retains the entire remediated local history (the 40 mapped commits plus subsequent publication documentation), includes the remote README commit as the second parent of a merge commit, and chooses the professional local README in the resulting tree. It never force-pushes or overwrites the repository.

## Repository security audit — blocked

- Gitleaks **8.30.0** was installed from the [official release](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.0) and verified against its checksum manifest. The historical prose false positive was removed; the full rewritten history scan returned **zero findings**. Current-tree scan has 11 ignored generated/local matches and zero tracked matches.
- Git history was rewritten with `git-filter-repo` 2.47.0 in an isolated clone. All 40 local commits were retained; author names and timestamps were preserved; only the owner's author/committer email changed to the approved GitHub noreply address. The single `main` branch was preserved; there are no tags. The pre-rewrite HEAD and unreachable old objects were pruned from the local checkout.
- The encrypted DPAPI `CurrentUser` backup remains outside the repository under the owner profile; decrypt-and-SHA-256 round trip passed. The 40-entry mapping is stored beside it. No remote push has occurred.
- The owner reports authenticating GitHub CLI in local PowerShell. This execution environment cannot access that session, so private visibility and the remote initial README commit remain **BLOCKED here**. The owner-side procedure above verifies both before upload.

## Publication blockers and checks

1. **License is unset.** The README must not grant reuse rights implicitly. Select and add a license before describing the code as legally open-source or publishing a public release.
2. **Name clearance is unresolved.** Public search found existing ClientFlow/ClientFlow CRM products, including [ClientFlow CRM for real estate](https://www.clientflowcrm.com/), a [ClientFlow platform for Australian SMBs](https://clientflow.com.au/), and a public GitHub repository already named [`clientflow-crm`](https://github.com/NOMANMUNEER/clientflow-crm). See the dated [candidate scan](NAMING_RESEARCH.md) for all eight proposed names. A repository slug can exist under different owners, but discoverability and confusion are real risks.
3. A public web search surfaced a historical CLIENTFLOW registration record, but this is not an authoritative current-status determination. The [USPTO Trademark Search system](https://tmsearch.uspto.gov/) says its database includes applied-for and registered marks; complete clearance must include relevant goods/services, territories, similar marks, and current status. Check the relevant national and regional registries and obtain qualified advice before public branding or commercial use.
4. Verify private visibility and the remote README-only initial commit using the owner-side procedure above before the first push.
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
