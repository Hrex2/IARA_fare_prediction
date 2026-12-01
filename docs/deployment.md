# IARA deployment preparation

This repository is prepared for a **single-origin Render Docker web service**. FastAPI serves the built Vite application and `/api` on the same host. This matches the app's relative API URLs and avoids cross-origin requests for the recommended deployment. `render.yaml` sets `autoDeployTrigger: off`; no deployment has been created or triggered.

## Why this architecture

| Option | Fit for this repository |
| --- | --- |
| Render, one Docker web service | Recommended. The container builds Vite, runs FastAPI, includes the trusted Stage 3 artifact, and serves both frontend and API. A persistent disk preserves the existing SQLite observation/watch store. The disk restricts the service to one attached instance, matching SQLite's single-writer deployment. |
| Vercel frontend + separate FastAPI | Vercel supports Vite, but this split requires a public API origin, a frontend build-time API-base setting, CORS allowlisting, and separate backend hosting. Current frontend calls use relative `/api` paths, so that split needs additional code. |
| Netlify frontend + separate FastAPI | Also suitable for static Vite assets, but requires the same API-base, CORS, and separate backend setup. |
| Railway Docker service | Technically compatible with the Docker image and persistent volumes, but does not simplify this single-origin setup over Render. |

As checked 1 December 2026, Render lists the `0.5c-512mb` compute plan at $7/month and persistent disks at $0.25/GB/month, making the declared 1 GB disk an indicated $0.25/month extra (about $7.25/month before tax, usage, or snapshot storage). Current pricing separately lists snapshot storage at $0.08/GB/month. Singapore is the closest currently listed Render region to India. Confirm region and plan availability in your account before creating a service; region cannot be changed on an existing service. Render documents that the default filesystem is ephemeral, a persistent disk is available to one instance only, prevents multi-instance scaling, and causes a short interruption on deploy. Disks receive automatic daily snapshots retained for seven days; full-disk restoration loses later writes, so retain an independently verified SQLite backup ([pricing](https://render.com/pricing), [regions](https://render.com/docs/regions), [disk and snapshots docs](https://render.com/docs/disks)). Vercel and Netlify document Vite static deployments at [Vercel](https://vercel.com/docs/frameworks/frontend/vite) and [Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/vite/). Railway pricing and volume terms should also be checked directly before choosing it.

## Final configuration and security review

- The Docker build uses Node 22 to produce `dist`, then Python 3.12 to install runtime requirements, migrate SQLite at container start, and run one Uvicorn worker on Render's `PORT`. A disposable local container constrained to the declared 512 MiB and 0.5 CPU completed fare search, booking-time comparison, SHAP, and LIME requests; Docker reported 244.1 MiB after the requests. This is a smoke measurement, not sustained or concurrent load testing. `.dockerignore` excludes caches, local databases, `.env` files, notebooks, and source archives while keeping the trusted Stage 3 model bundle and the frontend readiness JSON needed at build time.
- `/api/health` is the declared health-check route. FastAPI lifespan loads catalog, metrics, and model before the app accepts traffic. `IARA_ENV=production` disables `/api/docs` and `/api/openapi.json`; unexpected errors return generic text and log only request path plus exception type. Same-origin deployment leaves CORS empty; any split origin must be added as an exact HTTPS origin.
- `IARA_OBSERVATIONS_DB` points inside the disk at `/var/data`. The web service remains single-instance. Render disks are not visible to separate services or one-off jobs and prevent zero-downtime deploys. Render provides daily full-disk snapshots, but the current setup has no IARA-managed scheduled backup, off-host copy, or watch worker. Snapshot restore rolls the entire disk back and can lose post-snapshot writes.
- The latest Python audit is in [dependency-security.md](operations/dependency-security.md). A tested SQLite backup/restore procedure is in [sqlite-backup-restore.md](operations/sqlite-backup-restore.md). Authentication and notification decisions are recorded in [authentication-decision.md](architecture/authentication-decision.md) and [fare-watch-notifications.md](architecture/fare-watch-notifications.md).
- `.env.example` contains no credentials. Actual `.env` variants are ignored. Provider tokens belong only in server-side secret settings. The application does not load dotenv files automatically.

Render's official Blueprint reference documents Docker runtime, environment variables, persistent disks, and `autoDeployTrigger: off` ([Blueprint reference](https://render.com/docs/blueprint-spec)). The local YAML syntax and documented plan, region, disk, and auto-deploy values were checked locally. The Render CLI validator was not installed or run, and the API validator requires a workspace ID and authenticated account; mark platform validation **BLOCKED** until it is run with authorized access. No service was created or synced.

## Required accounts and access

- A GitHub account with access to `Hrex2/IARA_fare_prediction`.
- A Render account with permission to create a Docker web service and persistent disk.
- No Google Flights provider account is needed for the current link-only behavior. Do not set quote variables unless a comparable provider and fare-basis contract have been verified.

## Environment variables

Copy [.env.example](../.env.example) for reference. The application intentionally does not load dotenv files; set values in the shell or hosting provider's environment configuration. Never commit a real `.env` file or quote token.

| Variable | Local default / production guidance |
| --- | --- |
| `IARA_ENV` | `development` locally; set `production` on the host. Production disables interactive API docs and returns generic 500 details. |
| `IARA_LOG_LEVEL` | Defaults to DEBUG in development and INFO in production. |
| `IARA_CORS_ORIGINS` | Comma-separated exact origins. Leave empty for the recommended same-origin deployment. Production entries must be HTTPS origins without paths. |
| `IARA_STAGE3_ARCHIVE` | Defaults to the bundled `artifacts/iara-stage3-l7.zip`. Only point it at a trusted artifact. |
| `IARA_OBSERVATIONS_DB` | SQLite path. On Render use `/var/data/observations.sqlite3`, under the persistent disk. |
| `IARA_PUBLIC_DEMO` | Must be `true` in production; disables shared personal-watch routes. |
| `IARA_RATE_LIMIT_ENABLED` | Must be `true` in production; defaults to `false` for local development. |
| `IARA_RATE_LIMIT_WINDOW_SECONDS` | Sliding-window duration, default 60 seconds. |
| `IARA_RATE_LIMIT_REQUESTS_PER_MINUTE` | General API request cap, default 120 per window. |
| `IARA_COMPUTE_LIMIT_REQUESTS_PER_MINUTE` | Fare/reveal cap, default 30 per window. |
| `IARA_EXPLANATION_LIMIT_REQUESTS_PER_MINUTE` | Booking-time/SHAP/LIME cap, default 8 per window. |
| `IARA_EXPLANATION_CONCURRENCY` | Simultaneous SHAP/LIME calculations, default 1. |
| `IARA_MAX_API_BODY_BYTES` | Maximum API body size, default 65,536 bytes. |
| `IARA_MAX_API_QUERY_BYTES` | Maximum API query string, default 2,048 bytes. |
| `IARA_TRUSTED_PROXY_CIDRS` | Empty by default; only configure verified proxy networks for forwarded client IPs. |
| `IARA_GOOGLE_FLIGHTS_QUOTE_URL` | Optional normalized provider URL. Leave unset until provider verification. |
| `IARA_GOOGLE_FLIGHTS_QUOTE_TOKEN` | Optional server-side bearer token. Set only as a host secret. |
| `IARA_GOOGLE_FLIGHTS_FARE_BASIS` | Required comparable fare basis for provider matching. |

## Local setup and checks

From PowerShell in the repository root, install the development/test dependency set:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip==26.3
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
npm.cmd ci
npm.cmd run build
.\.venv\Scripts\python.exe -m pytest -q
```

For local development, start FastAPI and Vite separately. Vite proxies `/api` to port 8000; use the same Python environment for both API processes and browser tests.

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
```

```powershell
npm.cmd run dev -- --host 127.0.0.1
```

```powershell
$env:IARA_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
npm.cmd run test:browser
```

Local API health check: `http://127.0.0.1:8000/api/health`. The browser tests use a temporary SQLite database. The local app's regular database is `var/observations.sqlite3`.

## Build and run the production container locally

Requires Docker Desktop. From the repository root:

```powershell
docker build -t iara:local .
docker run --rm -p 8000:10000 -e PORT=10000 -e IARA_ENV=production -e IARA_PUBLIC_DEMO=true -e IARA_RATE_LIMIT_ENABLED=true -e IARA_OBSERVATIONS_DB=/tmp/iara-observations.sqlite3 iara:local
```

Verify `http://127.0.0.1:8000/api/health`, then `http://127.0.0.1:8000/` and `/api/config`. The `/tmp` database in this smoke command is disposable. Render config instead mounts a persistent disk at `/var/data`.

## Render deployment steps (manual; not performed)

1. Create a Render account and connect the `Hrex2/IARA_fare_prediction` GitHub repository.
2. Choose **New → Blueprint** and select this repository. Render reads `render.yaml` and builds from the root `Dockerfile`.
3. Review `region: singapore`, the `0.5c-512mb` plan, and the 1 GB persistent disk. Current listed compute plus disk is about $7.25/month before tax/usage; account and region availability must be confirmed. The disk is required to keep observation/watch history across restarts, but the service must remain one instance and deploys have a short interruption.
4. Keep `IARA_CORS_ORIGINS` empty because the frontend and API share the same origin. If a separate frontend is chosen later, add only its exact HTTPS origin and implement the missing frontend API-base configuration first.
5. Leave Google quote variables unset until a real provider, comparable fare basis, and quote validation have been approved.
6. Confirm `autoDeployTrigger: off` remains in place until deployment is explicitly approved. Set up automatic deploys only after review.
7. Build command is handled by the Dockerfile: `npm ci`, `npm run build`, then runtime Python dependency installation from `requirements.txt`. The container start command migrates SQLite and runs `uvicorn` on Render's `$PORT` with one worker.
8. Before storing any real watch/observation history, approve and test the off-host backup destination described in the SQLite operations guide. Then set Render's health-check path to `/api/health` (already declared in the blueprint). After a separately approved deployment, verify the HTTPS site, `/api/health`, `/api/config`, direct loads of `/explore`, `/research`, `/explain`, `/watches`, and browser console/network errors.

## Troubleshooting

- **Container cannot find the model:** confirm `artifacts/iara-stage3-l7.zip` is present in the repository and included by Docker build context. Do not substitute an arbitrary joblib file.
- **Startup fails on SQLite:** confirm the disk is mounted at `/var/data`, `IARA_OBSERVATIONS_DB` points inside it, and the service can write there.
- **Health check fails:** check model/archive startup logs and the host's `$PORT` configuration. The app completes startup only after loading its archive/model state.
- **CORS error:** this should not occur for same-origin hosting. For a split deployment, use exact HTTPS origins and do not enable credentials or wildcard origins.
- **API unavailable in Vite development:** start FastAPI on `127.0.0.1:8000`; Vite's configured `/api` proxy targets that address.
- **Google price is empty:** current behavior remains link-only unless a configured provider returns a matching itinerary, cabin, INR fare basis, and timestamp.

## Production limitations and approval gate

This is **deployment-prepared, not yet approved for traveler-facing production**. Fare watches are local records with a local test notification sink; no always-on worker or external notification delivery is configured. There is no authentication or per-user authorization; public launch must disable the shared demo watch endpoints or add an approved identity boundary. A persistent-disk deployment can retain SQLite data but must stay single-instance and needs verified off-host backup/restore operations. The archive is a held-out snapshot from 2023-01-15, not live fare tracking. Google Flights matching has no live quote provider. The IEEE manuscript and licensed hero photographs are absent. Review these limitations and explicitly approve a deployment before creating a Render service or enabling any automatic deployment.

## Downloadable research artifacts

The image includes the allowlisted prebuilt resources under `artifacts/public`; they are served by read-only `/api/research/artifacts` routes. The API does not accept caller-supplied paths or serialize a model per request. Review the dataset and model provenance, SHA-256 checks, and pickle warning in [model-artifacts.md](research/model-artifacts.md). The downloadable CSV is a held-out interpolation partition, not training data.


For the public route inventory, API protections, backup steps, resource limits, and manual launch/rollback procedure, see the [public demo checklist](deployment/public-demo-checklist.md). For model and dataset downloads, see the [research artifacts guide](research/model-artifacts.md).
