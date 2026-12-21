# ClientFlow CRM — project overview

ClientFlow CRM is planned as an open-source, client-centric CRM for service-based businesses. It manages client relationships, incoming requests, cases, services, private documents, expenses, payments, and reporting. Archival research and document services are the first real-world business use case that shaped its workflows; the product positioning is broader. The current application implementation uses a single-owner workspace and administrator/AAL2 security model. Public reuse rights remain ungranted until a license is selected.

**Tagline:** Clients. Services. Documents. Finance.

**First planned public release:** `v0.6.0-alpha`. Public release remains gated on license selection, repository/name availability, trademark clearance, and security/operations blockers recorded in the readiness documents.

## Goals

- Record client and case work with traceable status and activity histories.
- Keep sensitive records private and files behind authorization.
- Support Russian, English, and Romanian; default timezone Europe/Chisinau and reporting currency MDL.
- Demonstrate testing, security, accessibility, and operational recovery practices.
- Keep development cost at EUR 0 and avoid activating paid plans.
- Keep the domain model suitable for other service-based businesses instead of encoding archival-specific workflow assumptions into shared client, service, document, or financial concepts.

## Non-goals for Phase 01

No production feature implementation, cloud project, deployment, domain, public API, customer data, or website modification. MVP boundaries are in [roadmap](ROADMAP.md).

## Environments

The local repository path remains `C:\ArchiveFlowCRM` during rebranding. The existing Supabase development project `archiveflow-dev` and project reference remain unchanged. Production/demo infrastructure and the existing public website remain separate and unchanged.
