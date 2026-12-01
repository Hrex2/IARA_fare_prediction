# IARA deployment preparation

This repository is prepared for a **single-origin Render Docker web service**. FastAPI serves the built Vite application and `/api` on the same host. This matches the app's relative API URLs and avoids cross-origin requests for the recommended deployment. `render.yaml` sets `autoDeploy: false`; no deployment has been created or triggered.

## Why this architecture

| Option | Fit for this repository |
| --- | --- |
| Render, one Docker web service | Recommended. The container builds Vite, runs FastAPI, includes the trusted Stage 3 artifact, and serves both frontend and API. A persistent disk preserves the existing SQLite observation/watch store. The disk restricts the service to one attached instance, matching SQLite's single-writer deployment. |
| Vercel frontend + separate FastAPI | Vercel supports Vite, but this split requires a public API origin, a frontend build-time API-base setting, CORS allowlisting, and separate backend hosting. Current frontend calls use relative `/api` paths, so that split needs additional code. |
| Netlify frontend + separate FastAPI | Also suitable for static Vite assets, but requires the same API-base, CORS, and separate backend setup. |
| Railway Docker service | Technically compatible with the Docker image and persistent volumes, but does not simplify this single-origin setup over Render. |

Render pricing changes. The current [Render pricing page](https://render.com/pricing) lists persistent disks separately at $0.25/GB/month; web-service compute is an additional charge, so verify current plans before creating a service. Render documents that the default filesystem is ephemeral and a persistent disk is available to one instance only ([disk docs](https://render.com/docs/disks), [Docker docs](https://render.com/docs/docker)). Vercel and Netlify document Vite static deployments at [Vercel](https://vercel.com/docs/frameworks/frontend/vite) and [Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/vite/). Railway pricing and volume terms should also be checked directly before choosing it.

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
| `IARA_GOOGLE_FLIGHTS_QUOTE_URL` | Optional normalized provider URL. Leave unset until provider verification. |
| `IARA_GOOGLE_FLIGHTS_QUOTE_TOKEN` | Optional server-side bearer token. Set only as a host secret. |
| `IARA_GOOGLE_FLIGHTS_FARE_BASIS` | Required comparable fare basis for provider matching. |

## Local setup and checks

From PowerShell in the repository root:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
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
docker run --rm -p 8000:10000 -e PORT=10000 -e IARA_ENV=production -e IARA_OBSERVATIONS_DB=/tmp/iara-observations.sqlite3 iara:local
```

Verify `http://127.0.0.1:8000/api/health`, then `http://127.0.0.1:8000/` and `/api/config`. The `/tmp` database in this smoke command is disposable. Render config instead mounts a persistent disk at `/var/data`.

## Render deployment steps (manual; not performed)

1. Create a Render account and connect the `Hrex2/IARA_fare_prediction` GitHub repository.
2. Choose **New → Blueprint** and select this repository. Render reads `render.yaml` and builds from the root `Dockerfile`.
3. Review the selected region, service plan, and 1 GB persistent disk. The disk is required to keep local observation and watch history across restarts; it also means the service must remain a single instance.
4. Keep `IARA_CORS_ORIGINS` empty because the frontend and API share the same origin. If a separate frontend is chosen later, add only its exact HTTPS origin and implement the missing frontend API-base configuration first.
5. Leave Google quote variables unset until a real provider, comparable fare basis, and quote validation have been approved.
6. Confirm `autoDeploy` remains disabled until deployment is explicitly approved. Set up automatic deploys only after review.
7. Build command is handled by the Dockerfile: `npm ci`, `npm run build`, then Python dependency installation. The container start command migrates SQLite and runs `uvicorn` on Render's `$PORT` with one worker.
8. Set Render's health-check path to `/api/health` (already declared in the blueprint). After an approved deployment, verify the HTTPS site, `/api/health`, `/api/config`, direct loads of `/explore`, `/research`, `/explain`, `/watches`, and browser console/network errors.

## Troubleshooting

- **Container cannot find the model:** confirm `artifacts/iara-stage3-l7.zip` is present in the repository and included by Docker build context. Do not substitute an arbitrary joblib file.
- **Startup fails on SQLite:** confirm the disk is mounted at `/var/data`, `IARA_OBSERVATIONS_DB` points inside it, and the service can write there.
- **Health check fails:** check model/archive startup logs and the host's `$PORT` configuration. The app completes startup only after loading its archive/model state.
- **CORS error:** this should not occur for same-origin hosting. For a split deployment, use exact HTTPS origins and do not enable credentials or wildcard origins.
- **API unavailable in Vite development:** start FastAPI on `127.0.0.1:8000`; Vite's configured `/api` proxy targets that address.
- **Google price is empty:** current behavior remains link-only unless a configured provider returns a matching itinerary, cabin, INR fare basis, and timestamp.

## Production limitations and approval gate

This is **deployment-prepared, not yet approved for traveler-facing production**. Fare watches are local records with a local test notification sink; no always-on worker or external notification delivery is configured. There is no authentication or per-user authorization. A persistent-disk deployment can retain SQLite data but must stay single-instance and needs backup/restore procedures. The archive is a held-out snapshot from 2023-01-15, not live fare tracking. Google Flights matching has no live quote provider. The IEEE manuscript and licensed hero photographs are absent. Review these limitations and explicitly approve a deployment before creating a Render service or enabling any automatic deployment.
