# Private GitHub backup and workflow

## Project strategy

- ClientFlow CRM remains a private project under the existing product name.
- Repository: [iggavrilov/clientflow-crm](https://github.com/iggavrilov/clientflow-crm).
- The owner confirms the repository is private, the first push completed without force-push, `main` tracks `origin/main`, and both heads were `611c0a6b8ff4eef4339a05f3a10cf635929abe56` at completion.
- The owner reports 43 commits and a clean working tree after that push. The local checkout matched those details before the documentation edits in this commit. After this local docs commit, `main` will be one commit ahead of `origin/main` until an ordinary push.
- Do not make the repository public, create a public release/tag, or continue public/open-source publication work.
- ClientFlow remains the product name. Trademark/public naming research and MIT license preparation are suspended. Their prior records remain archived in their existing docs.
- GitHub Actions remains enabled within free-tier limits and must not receive credentials for the private Supabase project.

## Local verification after first push

Before the current documentation edits, the local checkout was on `main`, clean, tracked `origin/main`, and matched owner-reported HEAD `611c0a6b8ff4eef4339a05f3a10cf635929abe56`. Effective Git `user.name` exists; repository-local `user.email` is the approved GitHub noreply address. No authentication was repeated.

The owner confirmed that the CI remediation commit `a461f35` was pushed to the private repository and that GitHub Actions run `50826365749` completed successfully in 1 minute 16 seconds. All workflow steps passed, including Vitest, production build, Chromium installation, and Playwright E2E. Local `main` and `origin/main` both resolve to `a461f35`; the worktree is clean. No GitHub login or token was repeated for this confirmation.

For future runs, inspect recent checks in the existing authenticated local PowerShell session with:

```powershell
gh run list --repo 'iggavrilov/clientflow-crm' --branch main --limit 10 --json databaseId,status,conclusion,workflowName,url
```

Wait for a specific run with `gh run watch <run-id> --repo iggavrilov/clientflow-crm --exit-status`. Do not create another login or token for this check.

## Ongoing backup workflow

1. Keep `main` as the source branch. Use ordinary commits and ordinary fast-forward pushes only; never force-push to the private backup.
2. Before a push, verify the working tree is clean, inspect `git status -sb`, run a redacted Gitleaks full-history scan, and confirm no local environment, synthetic credentials, private files, or generated artifacts are staged.
3. Run `git push` and confirm `main` tracks `origin/main` and `git rev-parse main` equals `git rev-parse origin/main`.
4. Check the GitHub Actions result for the pushed commit. CI must use only backend-disabled configuration and never connect to `archiveflow-dev`.
5. Keep periodic Git bundles encrypted outside the repository. The verified pre-rewrite backup uses Windows DPAPI `CurrentUser`; retain it under the same Windows user profile and verify a decrypt/hash round trip before relying on it. GitHub is a source-code backup, not a database or Storage backup.
6. Do not include Supabase database backups, Storage objects, credentials, service keys, Auth tokens, MFA seeds, or real client information in GitHub backups.

## GitHub Actions CI

CI uses official `actions/checkout@v7` and `actions/setup-node@v7`, Node.js 22 for the app, read-only `contents` permissions, no persisted checkout credentials, lockfile-based npm caching, and no Supabase secrets. The workflow runs `npm ci`, lint, typecheck, deterministic Vitest, a backend-disabled build, and backend-disabled Chromium Playwright. Full details and local monitoring commands are in [`CI.md`](CI.md). The owner-verified successful run for commit `a461f35` is recorded above.

## Secret scan and history remediation record

- Gitleaks 8.30.0 full-history scan after the approved rewrite: **PASS, zero findings**. Current-tree scan: 11 ignored local/generated matches, zero tracked matches.
- The historical Gitleaks match was ordinary prose with whitespace, not a credential. It was removed to eliminate the false positive. No revocation or rotation was applicable.
- All 40 pre-rewrite commits were mapped and retained. Author display names and timestamps were preserved; only the owner's author/committer email was changed to the verified GitHub noreply address. Current local history includes later private-project documentation commits.
- The mapping and encrypted backup are stored outside the repository under the owner's local `.codex\backups\clientflow-history-pre-rewrite` directory.
- Applied Supabase migration file contents and all current application tree blobs remained unchanged through history remediation.

## Archived public preparation

Earlier documentation prepared public/open-source publication, a draft MIT license, dependency-license review, and alternative product-name research. The owner suspended that work on 2026-12-21. Those records are historical only and do not describe current project goals. This document does not authorize public visibility, a public release, Supabase modification, or Phase 07 implementation.
