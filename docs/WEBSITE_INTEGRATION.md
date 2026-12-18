# Website integration (future)

Do not change `arhivmoldova.md`, its DNS, Cloudflare configuration, or current external form during Phase 01. First inspect the existing integration with owner authorization and preserve its behavior.

## Proposed flow

```mermaid
sequenceDiagram
  participant Visitor
  participant Form as Existing public form
  participant Edge as Turnstile + Worker
  participant CRM as Restricted intake endpoint
  participant DB as CRM database
  Visitor->>Form: inquiry + consent
  Form->>Edge: HTTPS submission + challenge token
  Edge->>Edge: validate token, schema, limits, idempotency
  Edge->>CRM: server-authenticated insert-only request
  CRM->>DB: create pending inquiry
  DB-->>CRM: accepted ID
  CRM-->>Edge: acknowledgement
  Edge-->>Form: generic success
```

The public path may create an inquiry only; it has no read/update/delete, client search, or file access. Validate Turnstile server-side, schema and bounds, origin, throttling, idempotency key, and duplicate candidates. Avoid logging message contents. Store safely if CRM is unavailable and define retry/dead-letter policy before switching. Telegram notice is optional and contains no personal or inquiry details.

## Migration and rollback

Run shadow synthetic submissions first; compare delivery and spam/error rates. Keep existing form active while verifying new path. Cut over only with owner approval, monitoring and tested rollback. On failure restore original form action/configuration immediately; reconcile any accepted submissions idempotently. Never silently drop or duplicate inquiries. Verify retention and consent language separately.
