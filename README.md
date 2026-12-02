# IARA Flight Fare Research

IARA compares model estimates for domestic routes across India and demonstrates the original Stage 3 L7 model on held-out records. The frontend uses React, TypeScript, Vite and CSS Modules. FastAPI runs the archived Python pipeline. Home (`/`) checks model estimates and Model (`/model`) explains the pipeline and archived evaluation. Explainable opens Explainable AI (`/explain/ai`) for SHAP, LIME, and the booking-date comparison. Explainable Code (`/explain/code`) walks through the training notebook and inference code one cell at a time.

The [Phase 5 integration record](docs/phase5.md) documents the verified December example and the local watch API fixtures.

## Model Lab

Open Model and choose **Try the interactive example** to visit the Model Lab at /model/lab. Run the archived example or upload a UTF-8 CSV with the seven feature columns below and one recorded fare column (Fare or actual_fare, in INR). The Lab includes a downloadable sample. Uploads accept 30–1,000 rows, at least 20 distinct sets of flight inputs, and up to 48 KiB.

The Lab fits fresh copies of the pipeline in memory. The baseline uses the original forest parameters and a 90/10 Lab split. The two runs are scored on the test rows held out by both. The original research also reserved validation and calibration groups, so its published scores are a separate evaluation.

The Lab API exposes `GET /api/model-lab` for settings and preview rows, `GET /api/model-lab/sample.csv` for an upload-ready example, and `POST /api/model-lab/run` for paired scores and the recorded/baseline/trial fares used by the prediction plot. Send settings as query parameters using the keys in the configuration. For a file, set `dataset=upload` and send the UTF-8 CSV as the `text/csv` request body. The default uses the archived sample with an empty body.

## Local setup

Use Python 3.12 and Node.js 22 or later. Install runtime and test dependencies in a development environment with these PowerShell commands from the project root.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip==26.3
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
npm.cmd ci
```

For development, start the API in one terminal and Vite in another. Open [the development app](http://127.0.0.1:5173).

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload
```

```powershell
npm.cmd run dev -- --host 127.0.0.1
```

To serve the frontend build and API on [port 8000](http://127.0.0.1:8000), stop the development API, build the frontend, then start FastAPI again.

```powershell
npm.cmd run build
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

## Model and archived evidence

The confirmed app model is the fixed Stage 3 L7 Random Forest from `03_Validation_and_Information_Availability.ipynb`. The inference entry point is `backend/research.py::predict`, which calls the saved `L7_rf.joblib` pipeline with this feature order:

1. `Class`
2. `Source`
3. `Destination`
4. `Days_left`
5. `Journey_day`
6. `Duration_in_hours`
7. `Airline`

The archived pipeline uses one-hot encoding with unknown categories ignored, passes the two numeric features through, and returns INR directly. Prediction uses one inference worker for stable tree accumulation order. The parity tests allow an absolute tolerance of ₹0.00000001 for float differences. The API retains model precision and the UI formats currency to two decimals. Row IDs, flight codes, dates and recorded fares are excluded from the model input. The held-out date and flight code are shown as metadata.

The repository includes [the Stage 3 L7 runtime bundle](artifacts/iara-stage3-l7.zip), which a fresh clone places at `artifacts/iara-stage3-l7.zip`. No separate model or dataset download is needed. Its eight members are byte-for-byte copies from the supplied `IARA_stage3_results.zip` (SHA-256 `3694d58137c036d90fb098bbfdd12821e458313d9d78691ae48bc5c8838ea15b`). The bundle contains the model, benchmark, two research manifests, and the L7 validation, calibration, interpolation, and extrapolation exports. To use the original archive, set `IARA_STAGE3_ARCHIVE` to its absolute path in the FastAPI process environment. Load only a trusted archive because joblib deserialization can execute code.

The dataset originates from [Airfare ML: Predicting Flight Fares on Kaggle](https://www.kaggle.com/datasets/yashdharme36/airfare-ml-predicting-flight-fares). The full research notebooks and ZIPs remain separate from the GitHub import. They cover the earlier retrospective benchmark, alternate feature levels, risk and gain models, CatBoost, adaptive policies, EaseMyTrip replication, and cross-dataset comparisons. IARA reports metrics from the selected Stage 3 checkpoint:

| Held-out partition | Examples | MAE (INR) | RMSE (INR) | R² | MAPE |
| --- | ---: | ---: | ---: | ---: | ---: |
| Interpolation, 1–40 days | 35,227 | 3,786.93 | 6,341.30 | 0.9061 | 19.03% |
| Extrapolation, 41–50 days | 88,802 | 2,942.50 | 4,898.24 | 0.9338 | 18.00% |

The archive also contains WAPE, median absolute error, and bias. The interpolation and extrapolation partitions are group-disjoint retrospective evaluations. The source dataset was observed on a single date, 15 January 2023.

## Fare API and archive scope

On Home, choose a route, cabin and departure date to compare model estimates. The nearby-date selector updates the results for the selected date. Each reference links to Explainable with its route, booking date, departure date and reference ID, so the same fare can be reopened from its URL.

- Search uses archived validation, calibration and interpolation flight records. Supported combinations depend on historical coverage across Ahmedabad, Bangalore, Chennai, Delhi, Hyderabad, Kolkata and Mumbai, and across Economy, Premium Economy, Business and First. Search preserves direction and cabin.
- Fare API queries with a search date outside the historical snapshot use archived route/cabin/weekday profiles for airline and duration. These reference options cannot confirm flight availability. Queries using the 15 January 2023 snapshot date match the archived departure date.
- `Days_left` is departure date minus the fixed search date, in calendar days. `Journey_day` is the departure weekday. Fare estimation is limited to the fitted 1–40 day horizon. The Model page reports archived evaluation for both the 1–40 and 41–50 day holdouts.
- Week and Month use a Monday-to-Sunday week and calendar month respectively, clipped to the supported horizon. Each chart cell and its detail list use the same estimator and option catalog.

## Optional Google Flights quote API

Home links to Google Flights for current price checks. It can also request a matching quote for the lowest model estimate when that reference has a flight code. The observation endpoint returns an empty result unless an exact match is available. Its optional quote adapter is configured through these server environment variables.

| Variable | Purpose |
| --- | --- |
| `IARA_GOOGLE_FLIGHTS_QUOTE_URL` | URL of a normalized provider endpoint |
| `IARA_GOOGLE_FLIGHTS_QUOTE_TOKEN` | Optional bearer token kept on the server |
| `IARA_GOOGLE_FLIGHTS_FARE_BASIS` | Comparable fare basis verified against the original dataset and provider |

The adapter calls the provider with airport codes `origin` and `destination`, ISO `date`, research `cabin`, normalized `flight` code, `currency=INR`, and `fare_basis`. The provider must verify the complete itinerary, including any legs, and return the same fields plus `source: "Google Flights"`, `exact_itinerary: true`, a positive numeric `amount`, and a timezone-aware ISO `observed_at`. Where the provider cannot verify the match, it must return an unavailable result. An airline-level match cannot supply a price. Credentials belong in the FastAPI process environment.

## Live flight discovery

The additive read-only `GET /api/flights/search` contract is disabled by default because no approved provider or verified India route coverage is configured. See [flight discovery integration notes](docs/integrations/flight-discovery.md) for its criteria, normalized response, server-only configuration, provider assessment, and external-link behavior. The research frontend does not call this endpoint.

## Missing artifacts and checks

No model artifacts are missing for the implemented app. The raw training CSV and the earlier corrected notebook's exported app bundles were absent from the workspace. Neither is required for Stage 3 inference or held-out evaluation. A Google Flights quote provider, credentials, and verified fare-basis metadata were also absent, so live observed fare matching requires configuration.

Build first so the FastAPI routing tests can use the built frontend. Playwright starts FastAPI on port 8125 by default.

```powershell
npm.cmd run build
.\.venv\Scripts\python.exe -m pytest -q
npx.cmd playwright install chromium
npm.cmd run test:browser -- --workers=1 --reporter=line
```

## Deployment preparation

The app has a single-origin Docker deployment blueprint for Render. See the [deployment guide](docs/deployment.md) for architecture tradeoffs, environment settings, local container commands, health checks, and manual deployment steps. No hosted service is created or deployed by this repository configuration.

## Local fixture observation history

From a fresh checkout of the Phase 1 branch, use Python 3.12 in PowerShell:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip==26.3
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m backend.observations migrate
.\.venv\Scripts\python.exe -m backend.observations ingest initial
.\.venv\Scripts\python.exe -m backend.observations ingest initial
.\.venv\Scripts\python.exe -m backend.observations ingest all
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In another PowerShell terminal:

```powershell
Invoke-RestMethod 'http://127.0.0.1:8000/api/observations/latest?search_id=dec04-del-bom&dataset=fixture' | ConvertTo-Json -Depth 6
```

The local SQLite file is `var/observations.sqlite3` relative to the working directory.
Set `IARA_OBSERVATIONS_DB` in both processes to use a different path. Migration and
ingestion can be repeated, including after stopping and restarting FastAPI.
The command prints the latest state after ingestion. The API defaults to the
production partition, which is empty in Phase 1. Select `dataset=fixture` explicitly.

All example records come from the synthetic IARA fixture provider. They describe a
one-way DEL–BOM flight on 4 December 2026, Economy, one adult, taxes included,
nonrefundable, with 15 kg baggage. Search criteria include the complete ordered
itinerary with scheduled times, marketing and operating flights, cabin, currency
and fare basis. Amounts are stored in paise and returned in rupees. The successful
timestamps are 09:00 and 10:00 IST on 28 November, both at ₹4,500. The four subsequent
hourly checks reject mismatched segments, cabin, currency and fare basis. The 15:00
IST attempt records a provider failure. Times in the API are UTC.

Use `ingest hour-later`, `wrong-itinerary`, `wrong-cabin`, `wrong-currency`,
`wrong-basis` or `failure` as individual cases (each after the word `ingest`).
A retry of an identical event does not increase the row count. A different
provider observation time creates a new history entry even at the same price.
An available observation is the last comparable historical success. Check
`latest_attempt` separately for subsequent failures. A search without a
success returns `status: unavailable` and a null observation.

## Local fare watches and book-by reminders (Phase 2)

Use the Python setup above, bind FastAPI to loopback, and run schema migration
before using watches. The API uses the single identity `local-test-user`. All
watches read only the IARA fixture provider's validated synthetic observations.
Prices in watch requests and events are integer paise (₹4,500 = 450000).
Each polling command runs once and prints the durable local notification sink.

For a reproducible run, use a fresh DB path. In terminal A:

```powershell
$env:IARA_OBSERVATIONS_DB = "$PWD/var/phase2-demo.sqlite3"
$env:IARA_WATCH_NOW = "2026-11-28T08:00:00+05:30"
.\.venv\Scripts\python.exe -m backend.observations migrate
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8139
```

In terminal B, from the same worktree:

```powershell
$env:IARA_OBSERVATIONS_DB = "$PWD/var/phase2-demo.sqlite3"
$url = 'http://127.0.0.1:8139/api/watches'
foreach ($target in 450000,400000) {
    $body = @{kind='target'; target_minor=$target; deadline='2026-12-01T18:00:00+05:30'; timezone='Asia/Kolkata'} | ConvertTo-Json
    Invoke-RestMethod -Method Post -Uri $url -ContentType application/json -Body $body
}
.\.venv\Scripts\python.exe -m backend.observations ingest all
.\.venv\Scripts\python.exe -m backend.watches --at '2026-11-28T09:00:00+05:30'
.\.venv\Scripts\python.exe -m backend.watches --at '2026-12-01T18:00:00+05:30'
Invoke-RestMethod $url | ConvertTo-Json -Depth 6
```

`POST /api/watches` also accepts `kind: drop` or `kind: reminder` with the same
deadline and no target. The default fixed search is `dec04-del-bom`. For a
range, add both `first_date` and `last_date` (inclusive ISO dates). The reference
search supplies route, cabin, currency and fare basis. Range watches allow other
matching flights and identify the flight and date behind each comparison.
`ingest drop` adds a 16:00 IST ₹4,499 check on AI805 for 4 December.
`ingest alternate` adds a 17:00 IST ₹4,499 check on AI807 for 5 December.
Cancel a watch with `DELETE /api/watches/{id}`. Verify with
`.\.venv\Scripts\python.exe -m pytest -q`.

**Timing rules.** All persisted watch instants are UTC. The original IANA zone
is retained. The inclusive target window runs from creation through the
deadline. A check must have been both observed and retrieved by the evaluation
cutoff (the earlier of worker time and deadline). Stored eligible quotes,
including one exactly at the deadline, take precedence over fallback reminders.
An outage leaves the last successful observation time available. A date-only
reminder fires independently of prices.

Drop watches start with the latest known eligible observation per itinerary,
choosing the lowest of those for a flexible watch. When none exists, the
earliest eligible observation establishes the baseline (lowest fare for
simultaneous options). A strictly later, strictly cheaper observation triggers.
Fixed watches expire at departure. Ranges use India-local travel dates,
exclude each departed flight at evaluation, and expire at the end of the
last travel day. Expiry takes precedence when an overdue worker resumes.
Each match or reminder closes the one-shot watch.

SQLite write transactions serialize decisions. A unique outbox event and
terminal watch state commit together. A second transaction inserts the local
sink entry and marks delivery. Failures roll back delivery so the next
invocation can retry. Cancellation also suppresses an undelivered event.
The sink is a local SQLite table with one logical notification per watch.
The worker is invoked manually; deadlines are processed when it runs.

## Explainable example

Open `/explain/ai` directly. The page loads archived Delhi to Mumbai
Economy references and starts with G8-346 (option 1528), using a 28 November
2026 booking scenario for a 4 December departure. Changing the comparison
date recalculates the estimate for the same reference row. Both booking dates
must be 1 through 40 days before departure. The example dates are fixed to
make the interaction reproducible.

`POST /api/explanations/booking-time` accepts the original fare search fields
(`origin`, `destination`, `cabin`, `searched`, `departure`), the integer
`option_id` from the selected result's `optionId`, and `comparison_date`.
The signed INR difference is the comparison estimate minus the original estimate.
The reference identifier comes from the bundled L7 dataset and is checked against
the original journey. A missing match returns HTTP 404, an ambiguous match 409,
and an unsupported horizon 422.

## Airline Insights

The archive aggregation API `GET /api/insights/airline-fares` requires `source`, `destination`, and
`cabin`; optional filters are `airline`, `min_days`, and `max_days`. It returns
only recorded archive fares, with mean, median, and record count for each
qualifying lead-time point. It never mixes in model estimates. Each point needs
at least five records and each airline series needs at least five distinct
qualifying lead-time points. The interpolation 1–40-day and extrapolation
41–50-day partitions remain separate. Thin groups return an empty series with
an unavailable reason; unsupported filters return HTTP 422.

See [the Phase 3b endpoint contract, archive audit and thresholds](docs/redesign/phase-3b-airline-insights.md).

## Production configuration

The API has a liveness/readiness endpoint at `/api/health`. Set `IARA_ENV=production` to disable interactive API documentation and return generic details for unexpected server errors. Optional CORS origins are exact comma-separated origins in `IARA_CORS_ORIGINS`; leave this empty when serving the built frontend and API from the same host. The API never reads `.env` automatically. See [.env.example](.env.example) and the [deployment guide](docs/deployment.md) for environment setup, the Docker build, Render configuration, persistent SQLite storage, and deployment limitations. No deployment is performed by the repository configuration (`autoDeployTrigger: off`). See the [SQLite operations guide](docs/operations/sqlite-backup-restore.md), [dependency security review](docs/operations/dependency-security.md), [authentication decision](docs/architecture/authentication-decision.md), and [notification architecture](docs/architecture/fare-watch-notifications.md) before any deployment decision.

### Downloadable research artifacts

The data and sources section on the Model page offers the saved Stage 3 L7 pipeline, the held-out interpolation CSV, a Colab notebook, and a ZIP bundle. Provenance, exact feature order, pickle safety, and rebuild instructions are in [docs/research/model-artifacts.md](docs/research/model-artifacts.md). The CSV is held-out archive data, not the model's missing training dataset.


Public demo release preparation, route classifications, rate limits and manual recovery steps are documented in [docs/deployment/public-demo-checklist.md](docs/deployment/public-demo-checklist.md).
