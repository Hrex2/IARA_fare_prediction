# IARA exploratory advertised-fare pilot

On 30 November 2026 Google Flights displayed 20 selected nonstop Economy departures from Delhi (DEL) to Mumbai (BOM). The Stage 3 L7 pipeline evaluated 19 of 20 (95%). The remaining Air India Express offer is retained in the CSV with blank model and difference fields.

| Days before departure | Selected | Evaluated | Mean signed difference (₹) | Mean absolute difference (₹) | Mean absolute percentage difference |
|---:|---:|---:|---:|---:|---:|
| 2 | 4 | 3 | -17,469.79 | 17,469.79 | 69.71% |
| 4 | 4 | 4 | +384.90 | 398.71 | 6.29% |
| 7 | 4 | 4 | -4,279.49 | 4,279.49 | 38.21% |
| 14 | 4 | 4 | -1,263.78 | 1,263.78 | 15.38% |
| 28 | 4 | 4 | -931.93 | 931.93 | 13.51% |
| **All** | 20 | 19 | -4,040.55 | 4,205.53 | 26.45% |

Median absolute difference: ₹1,233.16. Estimates below / equal to / above the advertised fare: 16 / 0 / 3. Within 10%: 5 of 19.

## Sampling and interpretation

The completed search used one adult, one way, Economy, nonstop, INR. The previous evening produced three usable dates; all five dates were searched afresh on 30 November before inference. No previous-day offers were pooled. The final dated result captures started at 2026-11-30 23:16:54+05:30 and ended at 2026-11-30 23:17:50+05:30 (Asia/Kolkata). The CSV records the individual search and retrieval times. These are collection times; provider quote-generation times are unknown.

Google Flights initially displayed Top flights. For each date we captured the complete list, verified the advertised count, sorted by local departure time ascending, retained provider order for ties and selected the first four distinct departures. We deduplicated by date, carrier, nonstop route and departure/arrival times. A flight number is recorded only when matching expanded details were captured. Missing numbers do not prevent inference. Each source link repeats the search and prices can change.

| Departure | Listed results captured | Selected | Source |
|---|---:|---:|---|
| 2026-12-02 | 52 | 4 | [Google Flights](https://www.google.com/travel/flights?q=one+way+nonstop+flights+from+DEL+to+BOM+on+December+2+2026+economy&curr=INR&hl=en) |
| 2026-12-04 | 56 | 4 | [Google Flights](https://www.google.com/travel/flights?q=one+way+nonstop+flights+from+DEL+to+BOM+on+December+4+2026+economy&curr=INR&hl=en) |
| 2026-12-07 | 54 | 4 | [Google Flights](https://www.google.com/travel/flights?q=one+way+nonstop+flights+from+DEL+to+BOM+on+December+7+2026+economy&curr=INR&hl=en) |
| 2026-12-14 | 54 | 4 | [Google Flights](https://www.google.com/travel/flights?q=one+way+nonstop+flights+from+DEL+to+BOM+on+December+14+2026+economy&curr=INR&hl=en) |
| 2026-12-28 | 58 | 4 | [Google Flights](https://www.google.com/travel/flights?q=one+way+nonstop+flights+from+DEL+to+BOM+on+December+28+2026+economy&curr=INR&hl=en) |

## Model and calculation

Saved model commit: `14a3f24d132ed461e5112705255aae9ffc16b23e`. Runtime bundle SHA-256: `71e828a20ff24a3337d9b1a4ce2221de25187280b5ccc978bd5eef20bc52ba25`. Frozen pre-inference selection SHA-256: `f2e3662cc42858039a464e2eb80d8df1b39a60384cf0f99a2ec10b14fca784a4`.

The saved fitted pipeline takes cabin, origin, destination, calendar days before departure, departure weekday, duration in hours and airline. We matched encoder categories exactly after case normalization (IndiGo → Indigo); no carrier substitutions. No advertised fare entered inference. Signed difference is estimate minus advertised INR. Absolute percentage difference is 100 × absolute difference / advertised INR, averaged per evaluated offer. Calculations use unrounded estimates. Coverage uses all selected offers.

These are exploratory gaps against advertised flight-specific prices. Fare basis, baggage comparability, precise provider quote time and checkout totals are unverified. A single route, early departures, repeated flights and a small sample limit generalization. The original worktree, observation database and production accuracy metrics were left untouched.
