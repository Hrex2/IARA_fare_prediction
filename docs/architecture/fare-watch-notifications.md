# Fare-watch and notification architecture

## Implemented today

- `fare_watch`, `watch_event`, and `local_notification` are tables in the same SQLite file as observation history.
- The worker is a one-shot CLI command: `python -m backend.watches [--at OFFSET_AWARE_TIME]`. It is **not scheduled** and is not started by FastAPI's lifespan.
- Eligible fixture observations can create a durable one-shot `watch_event`; the local sink inserts one row per watch. Worker retries use the durable event and unique watch key to avoid another logical notification.
- The `/api/watches/deliveries` route lets the local UI display messages in its Watches page. It does not send an email, SMS, web push, or browser notification.
- A restart can retain watches/events/sink rows if it reopens the same SQLite file and the storage survives. On Render, that requires the persistent disk. There is no separate worker with access to that disk.
- If the app or worker is unavailable, no polling or delivery occurs. A later manual poll can process a deadline if the watch has not passed its flight expiry. If the poll resumes after expiry, current behavior marks the watch expired without creating a reminder. No alert is delivered while the process is down.
- The implementation is fixture-only and every watch uses the shared `local-test-user`. It must not be exposed as private production watch functionality.

## Future choices

| Component | Advantages | Risks and operational needs | Recommendation |
| --- | --- | --- | --- |
| Scheduled worker | Regular polling, deadline processing, retry after temporary failure; simple application logic. | Must coordinate worker overlap, time zones, retries, idempotency and monitoring. A separate Render worker cannot read the web service's attached disk; SQLite cannot serve as shared storage across services. | Before a separate production worker, migrate state to a shared managed database (for example PostgreSQL) and keep a transactional outbox/unique event key. A same-service in-process scheduler would keep SQLite but couples availability and remains single-instance. |
| Email | Works when the site is closed; receipts, reminders and opt-out are familiar. | Requires explicit consent, verified address, unsubscribe/suppression, bounce handling, provider secrets, delivery status, retries, abuse controls and provider costs/terms. | First external channel after account ownership is implemented. Keep a durable outbox and idempotency key; send only after opt-in. |
| Browser notifications | Useful for active users; no phone number required. | Permission can be denied/revoked; a page-open notification cannot deliver when closed. True background delivery needs a service worker, push subscription lifecycle, endpoint protection, and a push service. | Optional after consent UI and service-worker/security review. Store per-device subscriptions under an authenticated user. |
| External push/SMS/other provider | Can reach users outside the browser and may offer delivery receipts. | Per-message fees, provider outages, personal data transfer, regional compliance, consent/opt-out and secret management. SMS/WhatsApp may be expensive or constrained. | Do not choose until audience, regions, consent text and budget are approved. Use provider adapters with retries and never call them from prediction requests. |

## Suggested production flow

1. Authenticate the traveler and enforce watch ownership on all API operations.
2. Store watches, observation references, and a unique notification outbox event in one transactional database. For a separate worker, use shared PostgreSQL rather than sharing a Render SQLite disk.
3. Run an observable scheduled worker with bounded polling, lease/claim semantics, exponential retry, and a terminal failure queue. Alert creation is idempotent by watch/event key.
4. Send an opted-in email through an approved provider; persist provider message IDs and delivery state. Keep the price alert/reminder event even if the provider is unavailable.
5. Provide unsubscribe, cancel, retention/deletion, rate limits, and operational dashboards before enabling real accounts.

This architecture is proposed only. No worker schedule, database service, account layer, provider, browser push, email, SMS, or external notification has been implemented or activated.
