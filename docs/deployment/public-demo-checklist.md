# Public demo launch checklist

**Status: local preparation only. No service has been created or deployed.** This checklist describes the limited public research demo and the checks required before a separately approved deployment.

Phase 9 staging assessment and the separate, non-production Render blueprint are in [staging-deployment-report.md](staging-deployment-report.md) and [render.staging.yaml](../../render.staging.yaml). They do not create or authorize a Render service.

## 1. Architecture and enabled behavior

- One Docker web service serves the built React app and FastAPI from the same origin.
- One Uvicorn worker and one Render instance use the SQLite database mounted at `/var/data/observations.sqlite3`.
- Enabled: Home search, historical model estimates, Explore, historical Research examples, booking-time what-if, on-demand SHAP and LIME, read-only archive Airline Insights, public-mode capability status, and fixed-key research artifact downloads.
- Google Flights is an external link. No observed live fare is returned unless a comparable provider is configured; no provider is configured here.
- The model archive is the Stage 3 L7 research run dated 2023-01-15. Model estimates are separate from recorded archive fares. Archive fares are not live prices or price tracking.
- The research manuscript was not found in the supplied or inspected project files; the Research page retains its unavailable state.

## 2. Disabled behavior

- All `/api/watches` create, list, cancel and delivery routes return HTTP 503 in public demo mode. Existing SQLite rows are preserved. The UI states that personal watches and notifications are unavailable.
- There are no user accounts, ownership controls, production notification channels, live quote polling, or scheduled workers.
- Do not enable the public service for personal watch data or collect personal data until authentication and per-user authorization are implemented.

## 3. HTTP route classification

| Route family | Class | Public behavior |
| --- | --- | --- |
| `GET /api/health` | Public read-only / operations | Liveness check; exempt from request-rate counting |
| `GET /api/config`, `/api/public-mode` | Public read-only | Feature and capability metadata |
| `GET /api/observation`, `/api/observations/latest` | Public read-only | Matching observation or explicit unavailable state |
| `GET /api/insights/airline-fares` | Public read-only | Cached archive aggregation; never calls prediction |
| `GET /api/research/artifacts` and `/{key}` | Public read-only | Fixed allowlist only: model, dataset, notebook, bundle |
| `GET /api/fares` | Public computation | Stage 3 model inference, bounded and rate-limited |
| `GET /api/examples` | Public read-only selection | Held-out archive examples and optional filter |
| `POST /api/examples/{row_id}/reveal` | Public computation | One saved-pipeline inference for a held-out row |
| `POST /api/explanations/booking-time` | Public computation | Two saved-pipeline estimates for one resolved option |
| `POST /api/explanations/shap`, `/lime` | Public computation | On-demand explanation, one concurrent explainer by default |
| `/api/watches/*` | Public write/read, disabled | HTTP 503 when `IARA_PUBLIC_DEMO=true`; no watch data is returned or modified |
| `backend.sqlite_ops` | Internal/admin CLI | Not an HTTP route; operate only on an authorized local/host shell |
| Other `/api/*` paths | Unmatched | FastAPI 404; still subject to size and general rate controls |
| Static frontend paths | Public read-only | Built assets; `/api` and `/assets` errors are not rewritten to the app shell |

Production disables FastAPI interactive docs and OpenAPI. Unhandled exceptions return a generic message and routine logs omit query/body content and exception text.

## 4. Security controls and configuration

Implemented in `backend/security.py` without a new dependency:

- Maximum API body: `IARA_MAX_API_BODY_BYTES=65536` (64 KiB), including streamed/chunked bodies; oversized input returns 413.
- Maximum API query string: `IARA_MAX_API_QUERY_BYTES=2048`; oversized query returns 414.
- Public rate limiter is disabled by default in development and required in production. It is a sliding-window, in-memory per-process limiter: general 120, fare/reveal computation 30, and booking-time/SHAP/LIME 8 requests per 60 seconds by default. A response over limit is 429 with `Retry-After`.
- SHAP and LIME share a one-request-at-a-time cap by default (`IARA_EXPLANATION_CONCURRENCY=1`); a busy request receives 429.
- `OPTIONS` passes through. Health is exempt from request-rate counting. Query and body caps still apply to API traffic.
- `X-Forwarded-For` is ignored unless the socket peer belongs to an explicitly configured `IARA_TRUSTED_PROXY_CIDRS` network. For a trusted peer, the limiter walks the forwarding chain from the right and uses the nearest untrusted hop; malformed or oversized chains fall back to the socket peer. No `Forwarded` or arbitrary client header is trusted.
- Current Render proxy source ranges were not established. The blueprint leaves `IARA_TRUSTED_PROXY_CIDRS` empty, so requests can share one observed proxy IP bucket. This is safe against spoofing but coarse and could throttle multiple legitimate visitors together. Verify Render's documented inbound proxy behavior and configure only authoritative proxy CIDRs before relying on per-client limits. Never infer proxy ranges from outbound IP lists.
- Limits and body caps are process-local. They reset on restart and do not coordinate across multiple workers or instances. The blueprint specifies one instance and the Docker command uses one worker. A scaled deployment needs a shared limiter and separately approved infrastructure.

Production requires both `IARA_PUBLIC_DEMO=true` and `IARA_RATE_LIMIT_ENABLED=true`. CORS remains same-origin by default. If origins are split, configure exact HTTPS origins only. Provider credentials remain server-side and are not needed for this demo.

## 5. Render blueprint review

`render.yaml` declares Docker, `0.5c-512mb`, Singapore, `autoDeployTrigger: off`, `/api/health`, one 1 GB persistent disk mounted at `/var/data`, explicit public-demo mode, and request-limit configuration. Docker builds Vite assets, installs the pinned Python requirements, copies the saved model archive and the curated public artifact files, migrates SQLite, and starts one Uvicorn worker on `PORT`.

As checked on 2026-12-01, Render's pricing page lists the 0.5 CPU / 512 MB tier at $7/month; persistent disks are $0.25/GB/month and snapshot storage is $0.08/GB/month. A 1 GB disk therefore adds about $0.25/month before snapshot storage, tax, bandwidth and other charges. Confirm plan and region availability in the authorized account before any approval. [Render pricing](https://render.com/pricing), [persistent disks and snapshots](https://render.com/docs/disks), and [web service requirements](https://render.com/docs/web-services).

The local YAML and Docker settings can be reviewed without an account; platform/Blueprint validation, workspace access, service creation and deployment were not performed. Treat platform validation as **BLOCKED** until an authorized owner validates the blueprint in the Render workspace. Do not create or sync a service as part of this checklist.

## 6. Database backup and recovery

The mounted database path is `/var/data/observations.sqlite3`. Before a deployment or schema migration:

1. Pause writes/workers if the database has real data.
2. From an authorized shell, run the online backup CLI to a new candidate destination outside the mounted disk; validate it and record its SHA-256.
3. Securely transfer a validated backup to an encrypted, access-controlled location in a separate failure domain.
4. Never use a public HTTP endpoint, Git, or an unencrypted shared folder for database backups.

The full command, consistency guarantees, destination no-overwrite behavior, restore-candidate commands, and disposable tests are in [SQLite backup and recovery](../operations/sqlite-backup-restore.md). Render's daily snapshots are supplementary only: a snapshot restore replaces the entire disk and loses later writes; it is not an application-level SQLite backup. This project has no scheduled or off-host backup service.

## 7. Deployment, verification and rollback procedure

Only an authorized owner should perform these steps after separate approval:

1. Confirm the target branch and commit; verify the working tree and CI checks. Do not enable auto-deploy.
2. Confirm the official region/plan, persistent disk, rate settings, health route, and actual trusted-proxy policy in the account.
3. Back up and validate the SQLite database; confirm the off-host copy is accessible to the owner.
4. Create/configure the Docker web service manually from the approved branch. Keep `IARA_PUBLIC_DEMO=true`, `IARA_RATE_LIMIT_ENABLED=true`, same-origin CORS, and server-only secrets. Do not set unverified quote-provider variables.
5. After deployment, verify `/api/health`, `/`, `/explore`, `/api/config`, `/api/public-mode`, artifact metadata/downloads, historical labels, and that `/api/watches` returns 503. Verify unknown `/api` and `/assets` paths remain errors. Confirm the UI states that alerts and live fares are unavailable.
6. Watch memory, response times, 429 rates, SQLite lock errors, disk use, startup and worker logs. Stop public traffic if memory pressure, DB corruption, repeated errors or unexpected watch access occurs.
7. For rollback, disable traffic or stop the service, restore the prior application image/configuration without replacing the database, then re-check health and read-only database endpoints. Restore database contents only to a new candidate path after integrity review; never overwrite the current database in place. Retain the incident copy.

No deployment, account access, external message, backup of a real database, or service operation was carried out here.

## 8. Resource limits and suitability

The prior Phase 5 Docker smoke reported 244.1 MiB after a fare search, booking-time comparison, SHAP and LIME. In this phase, the local image was built at 245,219,405 bytes. A disposable local container reached `/api/health` 19.04 seconds after start (development smoke, no resource cap). Under Docker limits of 512 MiB and 0.5 CPU, a DEL–BOM fixture search returned 236 options, booking-time comparison, SHAP and LIME all returned HTTP 200, SHAP took 4.05 seconds, LIME took 0.22 seconds, and memory after the sequence was 243.6 MiB / 512 MiB; Docker reported `OOMKilled=false`. These are single-run measurements on the local host, not sustained or concurrent load results. This phase serializes expensive SHAP/LIME requests and adds per-process rate limits, but the 512 MB / 0.5 CPU plan is suitable only for a small, low-traffic research demo subject to monitoring. Do not claim capacity for concurrent public traffic from a single smoke measurement.

SQLite uses one persistent disk and has no multi-instance coordination. Connections can wait on locks; the backup guide notes the 30-second SQLite connection timeout. Static assets are served from the built image. Request size and concurrency limits do not impose a total request execution timeout; hosting-level timeout behavior and graceful termination should be confirmed before launch. If traffic or explanation latency is material, use a larger plan or a shared cache/queue/database only after approval and load testing.

Repeatable local-only resource check after a Docker build:

```powershell
docker image inspect iara-public-demo:local --format '{{.Size}}'
docker run --rm -e IARA_PUBLIC_DEMO=true -e IARA_RATE_LIMIT_ENABLED=true -p 10000:10000 --memory=512m --cpus=0.5 iara-public-demo:local
```

For actual startup, memory and response timing, run the disposable-container procedure recorded in the Phase 6 report. Do not direct load tests at public services.

## 9. First-visitor experience review

- Historical reference options and recorded held-out fares are labeled separately from model estimates.
- The archive date is shown as 2023-01-15; airline curves are recorded archive data, not tracking.
- Google Flights is a separate external link. Its amount and price difference remain empty without a matching configured observation provider.
- Personal watches and notification delivery are explicitly unavailable in public demo mode.
- Price-direction horizons remain “Awaiting observation history”; fixture scores are not forecast accuracy.
- The supplied IEEE manuscript was not found in inspected files. Do not imply a paper is available until it is added and reviewed.
