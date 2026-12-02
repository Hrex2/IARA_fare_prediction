# Replay the 4 December traveler journey

This page records the Phase 5 interface. In the current frontend, open `/explain#explainable-ai` directly for the same G8-346 example. The watch scenarios below describe the prior UI; the [README](../README.md#local-fare-watches-and-book-by-reminders-phase-2) documents the watch API and worker commands.

Use Python 3.12 and Node 22+ in the integration checkout. The repository includes the Stage 3 L7 runtime bundle. In PowerShell:

```powershell
py -3.12 -m venv .venv
$env:Path=(Resolve-Path .venv/Scripts).Path+';'+$env:Path
python -m pip install --upgrade pip==26.3
python -m pip install -r requirements-dev.txt
npm.cmd ci
npm.cmd run build
$env:IARA_OBSERVATIONS_DB=Join-Path $PWD ("var/demo-"+[guid]::NewGuid()+".sqlite3")
$env:IARA_WATCH_NOW='2026-11-28T08:00:00+05:30'
python -m backend.observations migrate
$env:IARA_OBSERVATIONS_DB
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8124
```

Open [the local demo](http://127.0.0.1:8124). Choose Delhi → Mumbai, Economy, 4 December 2026. Estimate fares, expand all options if needed, select G8-346, and open **Explain my fare**. The search clock is 28 November. Request SHAP and LIME, then change the comparison booking date to 1 or 3 December. The estimate changes from ₹5,986.27 to ₹6,022.09 or ₹6,071.60. Returning Home restores the selected reference. Both price-direction horizons read their state from the Phase 4 production readiness snapshot. Coverage is undefined for zero eligible anchors.

## Watch demonstrations

From Explain, open **Create or manage a fare watch**. The selected G8-346 reference has no linked comparable observation. Choose **Use AI805 fixture** to explicitly start a separate DEL–BOM Economy fixture journey. Watches use the local test identity. Each scenario below starts with a fresh database: stop the server and repeat the setup block starting at the database assignment. In a second PowerShell terminal in the same checkout set the exact database path printed by the server terminal, and activate the same Python environment:

```powershell
$env:Path=(Resolve-Path .venv/Scripts).Path+';'+$env:Path
$env:IARA_OBSERVATIONS_DB=Read-Host 'Paste the demo database path'
```

1. Create a fixed ₹4,500 target with the default deadline. Run the following commands, then choose **Refresh watches**. The local sink contains one AI805 alert for 4 December at ₹4,500, including after the worker restarts.

   ```powershell
   python -m backend.observations ingest initial
   python -m backend.watches --at '2026-11-28T09:00:00+05:30'
   python -m backend.observations ingest hour-later
   python -m backend.watches --at '2026-11-28T10:00:00+05:30'
   ```

2. Create a ₹4,000 target in a fresh scenario. Run the following and refresh. The observation panel shows the failed check alongside the earlier successful quote. The local sink contains a reminder for 1 December 18:00 Asia/Kolkata (12:30 UTC) with the last success time.

   ```powershell
   python -m backend.observations ingest initial
   python -m backend.observations ingest failure
   python -m backend.watches --at '2026-12-01T18:00:00+05:30'
   ```

3. In a fresh scenario choose flexible departures, 4–5 December, and a ₹4,500 target. Ingest `alternate` and poll at `2026-11-28T17:00:00+05:30`. The alert identifies AI807 on 5 December at ₹4,499. To exercise cancellation, cancel a newly created watch before ingestion and repeat polling in separate worker processes.

## Explanations

Both methods resolve the archived option in the original search and apply the comparison horizon to a copy. The full fitted pipeline supplies the INR estimate. Each explanation is requested independently.

Tree SHAP uses the fitted forest with tree-path-dependent feature dependence. Its reference population is represented by the fitted trees' training sample weights along their paths. Fitted transformer slices and one-hot category counts map each encoded column back to its input. Before returning an explanation the API checks that the reference plus all seven contributions reproduces the full pipeline estimate within ₹0.00001.

The empirical-neighborhood LIME regression samples up to 8,192 distinct, supported catalog feature rows with seed 1528. Categorical features encode equality to the selected value. Numeric distances are measured in reference-sample standard deviations. The nearest 512 observed journeys receive an exponential distance weight. The forest labels each journey via its full pipeline. A weighted ridge regression fits four out of every five distance-ranked rows. The remaining rows measure weighted local R². Signed local effects center coefficients on the weighted fit neighborhood. Rankings require sufficient neighbors, R² of at least 0.5 and absolute point error at most the greater of ₹100 or 10% of the fare. These are local display safeguards. They have no bearing on forecast release approval.

For G8-346 (option 1528), booking 28 November, the measured reference was ₹23,381.761949375003. Cabin, origin, destination, booking horizon, weekday, duration and airline contributed respectively −₹10,478.13, −₹787.02, −₹119.55, +₹1,580.68, −₹48.82, −₹6,693.62 and −₹849.03. The pipeline estimate was ₹5,986.267000873479. LIME estimated ₹6,573.4411339022045 with local R² 0.755918 and an error of +₹587.17. The strongest local effects were duration −₹3,151.08, cabin −₹2,891.95 and airline −₹1,412.21. On 3 December, the pipeline estimated ₹6,071.603575893005 and the LIME error was +₹886.63, which suppresses ranking. In one local process, first SHAP took 2.073 seconds including import, warm SHAP 0.010 seconds, and LIME 0.159 and 0.121 seconds. These timings exclude network and option resolution.

## Verification

```powershell
python -m pytest -q
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:browser -- --workers=2 --reporter=line
```

Playwright starts the production build on loopback port 8125 (override with IARA_TEST_PORT), a new temporary SQLite database and a fixed 28 November clock. Independent delivery cases use fresh databases and OS-assigned loopback ports. Production dependencies are authorized collection and retention, authentication, an always-on worker, external delivery, and sufficient approved observation history to evaluate each forecast horizon. Google Flights uses a price-check link in the local configuration.
