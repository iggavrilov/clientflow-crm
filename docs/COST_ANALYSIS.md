# Cost analysis

Target monthly incremental cost: EUR 0. No paid plan or service is activated. Vendor quotas and pricing change; recheck before use.

| Candidate | Free-tier findings checked 2026-12-18 | Operational caveat / possible cost |
|---|---|---|
| Supabase Free | $0; 500 MB DB, 1 GB file storage, 5 GB egress; 2 active projects; pauses after a week inactive | no automatic backups; production reliability/storage/compute may require Pro (currently from $25/mo) |
| Cloudflare Workers Free | 100,000 requests/day, 10 ms CPU/request, 128 MB memory, 64 MiB Worker, bounded subrequests | paid Workers begins $5/month; limits may constrain framework/rendering/ingestion |
| R2 | optional only | usage-based beyond applicable free allowance; verify current pricing/egress and account terms before adoption |
| GitHub Actions | free allowances depend on account/repository plan and current policy | private repo minutes/storage can be limited; no secrets/data/backups in public portfolio |
| Local tools | Node, npm, Git; open-source test/lint tools | hardware, power, internet, manual backup labor are real costs |

The zero-cost target is feasible for development and a small synthetic demo within quotas. It is not a dependable production service commitment: Supabase pause behavior, no automatic backups, constrained storage, shared free compute, and provider/account risk matter for business continuity. Obtain explicit business acceptance before real customer data or production reliance. Validate whether an additional active project for demo fits current project limits and separation needs. No estimate includes VAT, exchange rates, or future vendor changes.
