# Phase 4 readiness

**Traveler-facing status: awaiting observation history.** The builder and evaluation path are available for both horizons. Gate approval is pending. Real performance is **not evaluated**.

## Evidence inspected

The local Phase 1 SQLite snapshot in the sibling Phase 1 worktree contained the following successful INR observations. The original workspace and the Phase 1–3 worktrees were searched for observation databases. No external production history or research-use authorization was supplied.

| Partition | Observation period (UTC) | Observations | Comparable itineraries | Itineraries with repeat times | 3-day eligible anchors / pairs | 5-day eligible anchors / pairs |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Local fixture | 28 November 2026, 03:30–04:30 | 2 | 1 | 1 | 2 / 0 | 2 / 0 |
| Local production | Empty | 0 | 0 | 0 | 0 / 0 | 0 / 0 |
| External production | Not inspected (inaccessible) | Unknown | Unknown | Unknown | Unknown | Unknown |

The local fixture's two successful checks were one hour apart. Four rejected checks and one failed check contributed no fare observations. Both target windows lack a comparable success. No production source was approved for research in this run. Coverage with zero eligible production anchors is undefined.

The Stage 2 audit of the original India data reported 452,088 rows, 213,551 itinerary proxy groups, a single observation date (15 January 2023), and zero groups observed on more than one date. The Stage 3 manifest records the single booking date; Stage 8C records that multiple booking dates were unverified. The EaseMyTrip audit lacked usable observation dates and the Expedia audit had documentation only. Model predictions, held-out dataset fares and changes across departure dates do not supply later observed quotes.

## Reproduce

From the Phase 4 worktree root in PowerShell, using the existing project environment:

```powershell
$python = '..\supervised_project\.venv\Scripts\python.exe'
& $python -m research.price_direction --db ..\iara-phase1\var\observations.sqlite3
& $python -m research.price_direction --fixture --rows "$env:TEMP\iara-direction-fixtures.jsonl"
& $python -m pytest -q
```

For an independent checkout install the root requirements in a Python 3.12 environment and substitute that interpreter. The synthetic command runs without a database. To reconstruct the inspected example in an empty directory, set `IARA_OBSERVATIONS_DB` to a new SQLite file, run `python -m backend.observations migrate` and `python -m backend.observations ingest all`, then use the same path with `--db`. An inaccessible or invalid database exits with an error. The audit never creates a database.

For a future authorized cohort use a closed, standalone Phase 1 database snapshot and `--permissions reviewed-manifest.json`. The manifest must include its `sha256`, an `approved_sources` list matching provider names exactly and a `research_use_evidence` reference identifying the reviewed grant. An operator must verify the grant covers the selected source, records, retention and intended research. The digest binds that review to the snapshot; the command cannot authenticate a grant. Omit the manifest for an inventory-only production audit. Generated fixtures and rows marked as fixtures are ineligible for production evaluation.

## Traceable synthetic example

In the generated fixture, search ID `test-0` identifies DEL–BOM AI805 departing 4 December at 08:00 IST. Each observation ID also includes fixture flag 1, source `IARA fixture provider` and the exact observation timestamp. All three rows below were retrieved at observation time.

| Row | Observed UTC | Amount in paise | Label from anchor |
| --- | --- | ---: | --- |
| Anchor | 28 Nov 03:30 | 450000 | — |
| First comparable 3-day outcome | 1 Dec 03:30 | 462500 | rise |
| First comparable 5-day outcome | 3 Dec 09:30 | 437500 | fall |

At the anchor fare the flat band is ±10000 paise. A second candidate on 1 December at 04:30 is later than the selected 3-day outcome. The 5-day outcome falls exactly on the inclusive six-hour boundary. The JSONL records both observation IDs, both observation and retrieval times, the target instant, cutoff-window end, fare amounts, label and split.

## Readiness by horizon

The generated diagnostic cohort has 48 observations across 12 comparable itineraries. Training precedes 20 November 2026 00:00 UTC; evaluation ends before 10 December 2026 00:00 UTC. For each horizon each split contains 24 anchors, of which 18 are excluded because the target falls at or after departure. Six labeled anchors per split exercise the candidate and all three baselines. Zero synthetic windows crossed the split boundary in this cohort; a dedicated boundary test verifies purging. These counts describe test execution only.

| Horizon | Production train/test labeled pairs | Real performance | Decision |
| --- | --- | --- | --- |
| 3 days | 0 / 0 | not evaluated | awaiting observation history |
| 5 days | 0 / 0 | not evaluated | awaiting observation history |

For both horizons the local production audit removed zero anchors and supplied zero examples of every class. Macro-F1, bootstrap improvement, per-class precision/recall and route coverage are unavailable for real data. Production scoring requires usable training labels and a holdout meeting the provisional coverage and per-class sample minimums. With insufficient history the command reports real performance as �not evaluated�. Each JSONL row records the decision instant explicitly; the frozen protocol issues a decision at anchor observation time. The provisional gates, leakage rules and class definitions are recorded in [the frozen protocol](PROTOCOL.md). No probability output is proposed.
