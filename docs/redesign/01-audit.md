# IARA redesign audit · 1 December 2026

Baseline: integrated traveler revision `14a3f24`. **Verified** below means inspected in this revision, its runtime bundle, or the explicitly identified local materials. **Unverified** identifies evidence still needed. The pilot publication is a separate research branch.

## Verified · current traveler journey

| Entry | Components and behavior | Constraints for redesign |
|---|---|---|
| Home, #home | App, Navigation, SearchCard, Home, OptionText. Draft versus submitted search, swap, horizon validation, replay, nearby-date strip, day and week retry, ranked options with stable optionId. | Keep validation on Explore before submission, restore selection and expanded results on return. |
| #explore | Explore, RouteMap, OptionList. SVG airport diagram, route/flight mode, day/week/month, comparable quote or external link. | Keep keyboard-operable map/list, calendar minima, historical no-quote behavior and journey state. No Google Maps SDK. |
| #research and #research/evaluation | Research uses held-out partition, text filter, random matching example, reveal action, evaluation and findings accordions. | Keep Test the model reachable and filter before sampling. |
| #explain | Explain, Breakdown and MethodResult resolve one selected option and comparison date. Both Tree SHAP and empirical LIME are on demand. Direction reads the checked-in readiness contract. | LIME already ships. Skipping new LIME research views need not remove it. Both forecast horizons await observation history. |
| #watches | Watches creates, lists and cancels local fixture watches and reads deliveries. Requires explicit selection of AI805 when arriving from an archived reference such as G8-346. | Keep local sink, fixture flag, last success and latest failed check distinct. |

Verified in `src/main.tsx`, `journey.ts`, the four dedicated TSX modules, `css.d.ts` and `app.module.css`. App owns journey and selected option in memory. Hash changes switch pages and reset scroll. Unknown hashes fall back to Home. FastAPI mounts the built directory when present. A direct pathname for each proposed page needs explicit handling. One CSS Module contains global and page styling. Manrope and DM Sans are packaged locally. Dependencies include React 19, Vite 6, TypeScript and Lucide. No shared primitive library, Maps loader, Mermaid, syntax highlighter, offline page, CSV lab or configured ESLint script is present.

## Verified · FastAPI contracts

All dates below are ISO dates. Journey means origin, destination, cabin, searched and departure. Amounts are INR except fields explicitly named minor. Evidence: route handlers in backend/main.py, explanations.py, attributions.py, observations.py and watches.py, plus validation in quotes.py.

| Method and path | Input | Success response |
|---|---|---|
| GET /api/config | none | today, researchDate, defaultDeparture, horizon, cities[], cabins[], features[], metrics[] |
| GET /api/fares | journey, view=day/week/month | options[{optionId, airline, flight, duration, fare, referenceDate}], days[{date, fare or null}], daysLeft. Day returns an empty calendar. |
| GET /api/observation | journey, option=ranked index (default 0) | null or {fare, source, observedAt}. Replay and unconfigured provider return early. Matching requires the provider's exact-itinerary assertion, comparable criteria, positive amount and aware timestamp. |
| GET /api/examples | partition=interpolation/extrapolation, query, random | array of {id, origin, destination, cabin, departure, flight, airline, duration, days}. Up to 25 ordinary rows or one random match. |
| POST /api/examples/{row_id}/reveal | partition query | {prediction, recorded, difference} |
| POST /api/explanations/booking-time | JSON journey + option_id, comparison_date | option_id, departure, original and comparison {date,days,fare}, signed difference |
| POST /api/explanations/{method} | same JSON, method=shap/lime | fare, option_id, booking_date, departure, runtime_seconds plus reference and contributions for SHAP, or adequacy, reason, factors and available local estimate/difference/score/neighbors for LIME |
| GET /api/observations/latest | search_id, dataset=production/fixture | search_id, is_fixture, status, observation or null (itinerary criteria, amount, source, observed_at, retrieved_at), latest_attempt or null (status, reason, source, checked_at) |
| POST /api/watches | kind=target/drop/reminder, search_id, optional first_date and last_date, target_minor for target, aware deadline and timezone | 201 watch with id, owner, criteria, fixed_search_id, travel bounds, target_minor, baseline, timing, state, fixture flag |
| GET /api/watches | none | local owner's watch records |
| DELETE /api/watches/{watch_id} | integer id | {state} |
| GET /api/watches/deliveries | none | local events containing watch_id, owner, is_fixture, type, currency, deadline, timezone, quote, baseline, last_success_at and reminder price_check when applicable |

Verified failure paths include invalid horizons (422), unsupported routes and absent references (404), ambiguous reference (409), attribution failure (503), unavailable observation and missing observation schema. Two SQLite migrations separate attempts, successes, watches, events and local delivery. The CLI migrates/ingests fixtures and polls watches. No production collector or external delivery is bundled.

## Verified · evidence available to the redesign

- The eight-member Stage 3 runtime ZIP contains the saved L7 forest pipeline, benchmark, manifest, feature-level metadata and four partition exports. The exported header includes actual_fare, predicted_fare, row_id, flight code, departure date and seven model inputs. It lacks scheduled times, stops and layovers. Those fields in the AI805 synthetic itinerary cannot populate model search results.
- backend/research.py selects Class, Source, Destination, Days_left, Journey_day, Duration_in_hours and Airline, in order. The fitted categorical encoder ignores unknowns, the two numeric columns pass through, and the forest returns INR. The loader sets one inference worker. Current journeys use archived weekday profiles. Replay uses the reference departure date relative to 15 January 2023. Weeks and months clip to 1–40 days.
- The catalog combines validation, calibration and interpolation. Use the partition exports directly for recorded fares; catalog() drops the recorded amount. Distinguish a cross-section of flights with different lead times from repeated observations of the same flight. Supported cities are Ahmedabad, Bangalore, Chennai, Delhi, Hyderabad, Kolkata and Mumbai. Cabins are Economy, Premium Economy, Business and First.
- Stored benchmark, display precision: interpolation (1–40 days), 35,227 examples, MAE ₹3,786.93, RMSE ₹6,341.30, R² 0.9061, MAPE 19.03%. Extrapolation (41–50), 88,802 examples, MAE ₹2,942.50, RMSE ₹4,898.24, R² 0.9338, MAPE 18.00%. Keep values sourced from the run. Retrospective holdout metrics and online advertised-fare comparisons answer different questions.
- Local research inputs outside this branch include eleven notebooks in the original workspace, including 03_Validation_and_Information_Availability.ipynb. The separate original Stage 3 ZIP includes MAE_information.png and MAPE_pct_information.png. The tracked runtime bundle has no such figures. Verify individual cell, figure provenance and publication suitability before extraction.
- public/airplane.webp is 579 × 256 and described as mockup-derived. Six tracked Home review screenshots document previous layouts. The new ZIP contains three desktop PNG references (Home 1440 × 1743, Explore 1440 × 1380, Research 1440 × 1000). Its prices, charts and code placeholders supply layout guidance only.

## Verified · test inventory

Backend pytest covers both full notebook parity partitions (₹1e−8 absolute tolerance), feature isolation, calendar reuse, quote matching, replay and scenario resolution, SHAP grouping, LIME quality, SQLite history, watch races, delivery retry, and leakage/readiness in direction research. Chromium specs cover draft validation, nearby dates and retries, filtered random examples, historical versus current quote behavior, 320px selection restoration, explicit fixture switching, and independent delivery scenarios. Playwright uses 8125 by default, overridable via IARA_TEST_PORT.

## Unverified or missing

No manuscript, raw training CSV, licensed hero collection, production Maps configuration, global held-out SHAP artifact or reviewed per-section snippet/diagram manifest was identified in the tracked revision or template ZIP. Production credentials and live quote availability were not inspected. Local notebooks are available for review, but the complete published research narrative and rights to redistribute every source or image are unverified. Batch latency under concurrent traffic, zoom/contrast conformance, assistive technology behavior, field Web Vitals and map animation frame rate need measurement. The proposed redesign features and their tests are pending approval.
