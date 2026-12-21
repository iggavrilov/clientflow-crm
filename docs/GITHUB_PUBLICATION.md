# GitHub publication readiness

## Proposed publication metadata

- Product: **ClientFlow CRM** (short name: **ClientFlow**)
- Tagline: **Clients. Services. Documents. Finance.**
- Repository name: `clientflow-crm`
- Package: `clientflow-web`
- Initial release target: `v0.6.0-alpha`
- Description: `Open-source, client-centric CRM for managing clients, cases, services, documents, and finances. Built with React, TypeScript, Supabase, and Playwright.`

No Git remote is configured in this local checkout. The local repository path remains `C:\ArchiveFlowCRM`. No GitHub repository was created, and no code or release was pushed.

## Publication blockers and checks

1. **License is unset.** The README must not grant reuse rights implicitly. Select and add a license before describing the code as legally open-source or publishing a public release.
2. **Name clearance is unresolved.** Public search found existing ClientFlow/ClientFlow CRM products, including [ClientFlow CRM for real estate](https://www.clientflowcrm.com/), a [ClientFlow platform for Australian SMBs](https://clientflow.com.au/), and a public GitHub repository already named [`clientflow-crm`](https://github.com/NOMANMUNEER/clientflow-crm). A repository slug can exist under different owners, but discoverability and confusion are real risks.
3. A public web search surfaced a historical CLIENTFLOW registration record, but this is not an authoritative current-status determination. The [USPTO Trademark Search system](https://tmsearch.uspto.gov/) says its database includes applied-for and registered marks; complete clearance must include relevant goods/services, territories, similar marks, and current status. Check the relevant national and regional registries and obtain qualified advice before public branding or commercial use.
4. Verify the requested slug under the intended GitHub owner immediately before creating the repository. The local checkout has no origin remote, so the intended owner/namespace is not configured here.
5. Before public release, perform a clean-clone CI run, inspect the complete Git history for secrets and synthetic credentials, and review GitHub Actions permissions/dependency pinning. Existing CI covers install, lint, typecheck, unit tests, and build; authenticated integration suites require separately managed synthetic secrets and are not part of public CI.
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
