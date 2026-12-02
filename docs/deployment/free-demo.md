# IARA Free public demo

This configuration is for a **zero-compute-cost research demo**, not a durable or production service. The separate [`render.free.yaml`](../../render.free.yaml) Blueprint creates `iara-free-demo` from `codex/redesign-audit` in Singapore, runs the Docker service on Render's Free web-service plan, checks `/api/health`, disables automatic deploys, attaches no disk, and leaves live flight discovery disabled. It does not alter `render.yaml` or `render.staging.yaml`. The Dockerfile startup command was minimally changed to run the idempotent SQLite migration in the existing FastAPI lifespan instead of launching a second Python interpreter first.

## Render Free limits and expected cost

Render currently lists the Free web-service plan at **$0/month**, with **0.1 CPU and 512 MB RAM**. Each workspace receives **750 Free instance-hours per calendar month**, shared by its Free services. A single continuously active service fits within 750 hours in a 31-day month (744 hours); other Free services in that workspace consume the same allowance. Spun-down time does not consume instance-hours. If the workspace uses all 750 hours, its Free web services are suspended until the next month.

Free services spin down after **15 minutes without inbound HTTP or WebSocket traffic**. A later request starts the service again; Render says startup takes about **one minute**, and it may vary. Render can also restart a Free service at any time. Free filesystems are ephemeral: runtime file changes disappear on spin-down, restart, or redeploy. Free web services cannot attach persistent disks. Render also applies workspace bandwidth and build-pipeline allowances; overages may cause charges when a payment method is present or suspension/paused builds otherwise. Check the workspace billing dashboard before launch.

Thus the expected service compute cost is **$0/month**, with no disk charge. This is not a guarantee of zero workspace charges if other services, bandwidth, build-pipeline overages, custom domains, or paid resources are involved. [Render Free services](https://render.com/docs/free), [current plan sizes](https://render.com/docs/compute-plans), and [pricing](https://render.com/pricing) are authoritative; confirm terms in the target workspace before creating the service.

## Data and SQLite behavior

The blueprint sets `IARA_OBSERVATIONS_DB=/tmp/iara/observations.sqlite3`. During FastAPI lifespan initialization, the existing idempotent migration creates parent directories and the SQLite file before startup completes, so a first boot does not require a pre-existing database. The file is intentionally under temporary storage. **Observation history, attempt history, watch records, and notification events are disposable and may disappear at any restart, spin-down, or redeploy. Do not store important or personal user information.**

`IARA_PUBLIC_DEMO=true` causes all watch create/list/cancel/delivery APIs to return the existing public-demo unavailable response. This is not authentication: no personal watches or user-owned state are supported. The local test sink is not an external notification service. Other observation history endpoints may return empty/unavailable results after the temporary database is recreated. No critical fare-search, estimate, research, insight, or explanation path depends on persistent SQLite writes.

The Stage 3 model archive, held-out datasets, frontend, and research downloads are packaged into the Docker image. They remain available across service restarts as part of the deployed image. The free configuration does not change the Stage 3 model or its inference path.

## Feature compatibility and limitations

- Fare estimates use the packaged Stage 3 L7 pipeline. SHAP and LIME run on demand through the same pipeline. Free compute is constrained to 512 MB RAM and 0.1 CPU; slower responses, cold starts, memory pressure, or process restarts remain possible. The earlier complete 512 MB / 0.1 CPU smoke passed health, fare prediction, SHAP, LIME, archive insights, research downloads, public-mode checks, disabled watches, and disabled live search. Its peak cgroup memory was 247,259,136 bytes (about 236 MiB). A subsequent final-review run passed health, fares, SHAP, LIME, insights, artifacts, and public-mode checks, but peaked at 464,482,304 bytes (about 443 MiB). Neither run was OOM-killed or restarted. The higher peak leaves less memory headroom; hosted behavior remains unverified.
- Repeated strict startup probes varied. Measured time to `/api/health` was 95.2, 106.85, and 114.07 seconds on three runs. Another run missed the 180-second initial window and returned HTTP 200 during longer diagnostics at about 239 seconds. The image therefore **can run within Free limits, but reliable startup within 180 seconds remains uncertain**; actual Render health-check timing needs verification before treating the demo as launch-ready. Render's approximately one-minute spin-up estimate describes platform behavior, not IARA's measured initialization.
- On the earlier complete run, `docker run` returned in 4.15 seconds, the first fare request took 2.13 seconds after readiness and completed 108.99 seconds after container launch, SHAP took 39.96 seconds, and LIME took 4.73 seconds. In the final-review run, `docker run` returned in 6.11 seconds, health returned at 114.07 seconds, the first fare request took 0.89 seconds, SHAP took 15.24 seconds, and LIME took 1.81 seconds. SHAP/LIME imports are deferred until their endpoints are requested; this keeps optional explanation dependencies out of startup and moves their cold-import cost to the first explanation request.
- Historical Airline Insights and research downloads read packaged archive files, not the ephemeral SQLite database.
- Live flight discovery is **disabled** (`IARA_FLIGHT_SEARCH_ENABLED=false`). No live provider, credentials, or verified coverage is configured. Google Flights remains an external link.
- IARA remains a flight research/discovery tool. It does not book flights, sell tickets, accept payments, or handle reservations.
- No application authentication exists. Personal watch functionality remains disabled, and no sensitive or durable user records should be entered.
- Automatic deploys are disabled. Deployments require a manual action after an approved source revision is connected.

## Free demo compared with paid staging

| | Free demo | Paid staging blueprint |
| --- | --- | --- |
| Render service | `iara-free-demo` | `iara-staging` |
| Compute | Free: 0.1 CPU / 512 MB RAM | `0.5c-512mb` (0.5 CPU / 512 MB) |
| Approximate compute charge | $0/month within workspace allowances | Previously assessed at about $7/month |
| Idle behavior | Spins down after 15 minutes; cold start around one minute | Does not use Free spin-down behavior |
| Persistent disk | None | Separate 1 GB disk mounted at `/var/data` |
| SQLite | Temporary `/tmp` file; data can disappear | Disk-backed, though still not a complete backup strategy |
| Automatic deployment | Disabled | Disabled |
| Live flight search | Disabled | Disabled |

Paid staging's earlier cost estimate included approximately $0.25/month for its 1 GB disk, excluding snapshots, usage, and taxes. The current paid amount and plan availability must be rechecked in Render. The Free Blueprint must not be used to modify or upgrade either paid service.

## Verification performed locally

Checked on 2 December 2026. These results are local only; Render Blueprint validation and hosted behavior are not verified.

| Check | Result |
| --- | --- |
| Backend | `.venv\\Scripts\\python.exe -m pytest -q` — 122 passed, one Starlette/httpx deprecation warning. |
| Frontend | `npm.cmd run build` — passed. |
| Browser | `npm.cmd run test:browser -- --workers=2 --reporter=line` — 34 passed. |
| Docker | `docker build --tag iara-free-optimized:local .` — passed. |
| Blueprint structure | PyYAML parsed `render.free.yaml`; assertions confirmed the `free` plan, target branch, `/api/health`, auto-deploy off, no disk, and required safe environment values. Render's own account-aware Blueprint validator was not run. |
| Startup component profile | Under a 512 MB / 0.1 CPU cap: app/router imports 40.50s, in-process SQLite migration 0.60s, catalog load with selected columns 7.50s, metrics 0.10s, Stage 3 model load 34.70s. Model and imports dominate. A preceding `-X importtime` profile showed the eager `sklearn.linear_model.Ridge` import (used only by LIME) accounted for about 49s cumulative import time. |
| 512 MB / 0.1 CPU application smoke | Earlier complete run: all tested routes passed, first fare request 2.13s after readiness, SHAP 39.96s, LIME 4.73s, peak 247,259,136 bytes. Final-review run: health, fares, SHAP, LIME, insights, artifacts, and public mode passed; first fare 0.89s, SHAP 15.24s, LIME 1.81s, peak 464,482,304 bytes. No OOM kill or restart in either run. |
| Startup-window repeatability | Health at 95.2s, 106.85s, and 114.07s on three runs; another run missed 180s but returned 200 at about 239s during extended diagnostics. Startup inside 180s is not yet reliable across these local runs. |

## Local verification commands

From PowerShell in the repository root, build the same Docker image and run it with Render Free-like CPU and memory limits and a temporary SQLite location. Allow a longer diagnostic window because local startup has varied:

```powershell
docker build --tag iara-free-optimized:local .
docker run --rm --name iara-free-demo-smoke `
  --memory=512m --cpus=0.1 -p 127.0.0.1:18766:10000 `
  -e PORT=10000 `
  -e IARA_ENV=production `
  -e IARA_PUBLIC_DEMO=true `
  -e IARA_RATE_LIMIT_ENABLED=true `
  -e IARA_FLIGHT_SEARCH_ENABLED=false `
  -e IARA_OBSERVATIONS_DB=/tmp/iara/observations.sqlite3 `
  iara-free-optimized:local
```

In another PowerShell window, verify health, fare estimates, SHAP/LIME, archive insights, downloads, and the unavailable live-search response. Stop the container with `Ctrl+C`; `--rm` removes the temporary database with the container.

Example fixed-date checks (the model what-if uses archived option `1528`):

```powershell
curl.exe -i http://127.0.0.1:18766/api/health
curl.exe "http://127.0.0.1:18766/api/fares?origin=Delhi&destination=Mumbai&cabin=Economy&searched=2026-11-28&departure=2026-12-04"
$body = '{"origin":"Delhi","destination":"Mumbai","cabin":"Economy","searched":"2026-11-28","departure":"2026-12-04","option_id":1528,"comparison_date":"2026-11-28"}'
curl.exe -i -X POST http://127.0.0.1:18766/api/explanations/shap -H "Content-Type: application/json" --data-raw $body
curl.exe -i -X POST http://127.0.0.1:18766/api/explanations/lime -H "Content-Type: application/json" --data-raw $body
curl.exe "http://127.0.0.1:18766/api/insights/airline-fares?source=Delhi&destination=Mumbai&cabin=Economy"
curl.exe http://127.0.0.1:18766/api/research/artifacts
curl.exe -sS -o NUL -w "%{http_code} %{size_download} bytes" http://127.0.0.1:18766/api/research/artifacts/model
curl.exe -i http://127.0.0.1:18766/api/watches
```

The watch request is expected to return HTTP 503. To verify live search's unavailable state, use a departure date 1–40 days after the current Asia/Kolkata date; the expected response is HTTP 503 because the provider is unconfigured.

Render free-tier details change. Re-check the linked official docs and workspace usage before launching. **No Render service has been created or deployed by this configuration work.**
