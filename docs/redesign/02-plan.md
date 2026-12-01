# IARA redesign implementation plan

**Decision requested:** approve Phase 1 on the integrated baseline and the proposed sequence below. The three PNGs guide layout. Data availability governs every label, chart and control. The inherited tests are the compatibility contract.

## Component ownership and navigation

```text
AppShell / Journey state (draft, submitted journey, selected option, return page)
  Header / SkipLink / MobileMenu / Footer / status announcements
  Home
    AircraftHero / SearchCard + EditSearch / NearbyDates / FareResults / AirlineInsights
  Explore
    ModeControls / PeriodGrid / RouteMap + accessible route list / OptionCards / DetailDrawer
  ResearchLayout
    PaperReader + ExperimentIndex + existing TestTheModel
    ExplainableAI / HeldOutExplanation / CodeExplorer + Diagram
    ModelLab / FileDrop / ValidationReport / EstimatesTable
  Explain (existing selected-flight scenario, SHAP and LIME) / Watches (fixture management)
  NotFound / Offline
```

Keep journey state above page transitions. Selection is keyed by optionId scoped to the original journey. Changing the route, cabin or departure invalidates it. Preserve old hash links, including #research/evaluation, as aliases. Add canonical paths with narrowly scoped FastAPI HTML entry routes so refresh and back/forward work. Place plain fragment anchors inside those paths. Unknown API requests must retain API errors. Persist only Research tab preference and restore focus to the page heading on navigation. Default Research entry still makes the held-out test immediately accessible.

## Endpoint decisions

**Existing and retained:** all contracts listed in 01-audit.md, including indexed quote lookup, stable scenario resolution, watches, and local LIME. Reuse the filtered examples endpoint to select held-out rows and existing config metrics for both research surfaces.

| Proposed addition | Request | Response and handling |
|---|---|---|
| GET /api/insights/airline-fares | airline, source, destination, cabin, min_days, max_days; integers within 1–40 | {airlines:string[],series:[{airline,points:[{daysLeft,meanFare,count}]}],observationDate,note}. Aggregate actual_fare by lead time from archived in-range records, deduplicate by stable row ID, retain sample counts and gaps. Suggest a minimum two distinct lead times for a curve; expose thin data as empty series. Validate ordered range and known categories (422). |
| GET /api/research/explain/global | none | {model,partition,sampleCount,seed,method,features:[{feature,meanAbsoluteInr}]}. Generate offline on a deterministic held-out sample. Aggregate transformed columns for each row **before** taking absolute values and averaging. Include artifact/model hashes and verify at load; return unavailable (503) for absent or mismatched artifacts. |
| POST /api/research/explain/local | JSON {partition,row_id} | {model,partition,row_id,baseInr,estimateInr,contributions:[{feature,signedInr}]}. Select original held-out features, reuse grouped Tree SHAP, enforce existing additivity tolerance, 404 unknown row, 503 explainer unavailable. Use the fitted tree path counts as the reference and describe the sampled holdout as the evaluation population. A different background assumption requires separate validation. |
| POST /api/lab/validate | UTF-8 CSV file via multipart, optional recorded-fare field named actual_fare | {valid,rowCount,columns:[{name,type,missing}],duplicates,issues:[{row,column,code,message}],preview:[first ten rows]}. Proposed cap 2 MB and 5,000 data rows; reject oversize (413) and unsupported media (415). Require seven named model columns in order. Report duplicate headers, wrong order, unsupported categories, nonfinite or invalid numeric values, same-city routes and out-of-range days. No implicit aliases. |
| POST /api/lab/estimate | same file and schema; repeat validation server-side | {rows:[{row,estimateInr}],summary:{count,min,mean,max},metrics:null or {mae,rmse,r2}}. Invalid content 422 with safe issues. Optional recorded fare is evaluation-only; explain undefined R² for insufficient or constant targets. Download results locally as CSV, neutralize spreadsheet formulas in any echoed text. |
| Static build artifact | allowlisted files or curated notebook cells, revision and declared line ranges | [{id,path,start,end,language,source,explanation,mermaid}]. Verify each excerpt against source and render each matching diagram in CI. No arbitrary filesystem endpoint. |

**Requires verification before implementation:** time and peak memory for a 5,000-row request alongside interactive search; repeated-request behavior and safe concurrency limits with the saved single-worker pipeline. Use bounded streaming input, length checks independent of Content-Length, text parsing, server-owned model paths and temporary-file cleanup. Add multipart support only if needed. If batching impairs the interactive service, stop for a decision on the limit or execution strategy.

## Delivery sequence and gates

| Phase | Increment | Evidence required |
|---|---|---|
| 1 · Foundation | Implement tokens, local fonts with swap, 44px targets and instant focus ring. Build common Button/Input/Select/DatePicker, Badge/Card, Tabs/Accordion, Modal/Drawer/Tooltip, Table/Chart, Skeleton/EmptyState/ErrorState/Toast, Progress/FileDrop incrementally with working consumers. Add reduced-motion and document-visibility hooks and token-based timing. | Calculate contrast for actual foreground/background pairs including focus, disabled and badge states. Record ratios and necessary palette adjustments. Test keyboard focus/trapping, escape and focus return. |
| 2 · Shell | Deep navy navigation, distinct Research tabs, mobile menu, real footer links, legacy-link migration, accessible offline/404 views. Use a short opacity transition with immediate navigation. | Direct load, reload, back, keyboard navigation and selected-flight restoration for both Home and Explore. Preserve old test selectors and behavior. |
| 3 · Home | Implement the reference hero and overlaid search. Preserve swap, validation, replay, retries and nearby dates. Submit immediately and collapse to an accessible edit bar. Show distinct Model estimate, Historical reference and Verified live price labels. Show unavailable text when appropriate; keep fixtures explicitly synthetic. Build the 35/65 Insights panel with lead-time range chips, single-snapshot note, counts and table alternative. | Source only licensed photos, log URL, author and licence in public/images/hero/CREDITS.md. Produce 1280/1920/2560 AVIF, WebP, JPEG. Preload first, decode before transition, pause manually/on hidden tab/offscreen, static for reduced motion or single image. Test search and chart empty, error and retry states. |
| 4 · Explore | Lazy-load Maps on Explore, add seven static airport coordinates, advanced markers and geodesic routes. Keep the list available during load or failure. Map/list share a route selection; flight selection retains optionId. Use existing single-route API for bounded multi-destination comparisons with cancellation and per-route errors. Day/week/month keep fixed search date. Provide flight, route and destination modes, estimated-fare budget, airline/cabin and duration/fare sort. Omit unsupported schedule/stops controls. | Prototype cancellable geometry interpolation, record frame times, fall back to animating the selected route if necessary. Test card ↔ map synchronization, calendar minima, list-only use, missing key/load failure, mobile drawers. Document restricted browser key, Map ID, referrer allowlist, API restriction, billing alert and quota. Existing gitignore supports untracked .env.local and tracked .env.example. |
| 5 · Paper and experiments | Keep held-out test, evaluation and findings. Use sticky desktop contents and mobile contents sheet. Curate objectives, methods, figures and captions against actual notebook cells and exports; label missing material. Render manuscript-unavailable state until provided. | Verify every figure/table against a specific source. Test lightbox focus return, navigation, text alternatives and absent manuscript. |
| 6 · Explainable AI | Explain the seven inputs, fitted encoding, forest averaging, INR output and retrospective limitations. Add measured global and chosen held-out local SHAP. Preserve traveler booking-time what-if and existing local LIME. | Check seven-feature grouping and additivity against full-pipeline predictions, sample reproducibility and explainer failure isolation. Use signed bars and text/table values. |
| 7 · Explainable Code | Generate excerpts at build time. Provide real source locations, copy feedback, authored per-section diagrams, and lazy-loaded highlighting/Mermaid in a stable-height frame. | Test copied text, file boundaries, diagram render, tab keyboard behavior and overflow confined to the viewer. |
| 8 · Model Lab | Validate capped CSV, show column types, missing values, duplicates and preview; estimate on explicit action. Use real upload progress and cancellation, indeterminate inference progress where counts are unavailable, table pagination above 50, chart and CSV download. | Compare valid rows against direct saved pipeline output; test all rejection paths, no-target output, optional recorded target, retries, cleanup and export. |
| 9 · Release checks | Review all states, all data sources and preservation of existing traveler workflows. | TypeScript/build, full pytest including both parity partitions, Chromium at 1440/1024/768/390 and 320, keyboard walkthrough, 200% zoom, normal/reduced motion, secret scan and production bundle inspection. ESLint only if configured. Report actual tested behavior and open acceptance items. |

## Motion and acceptance details

Use CSS transitions and small hooks before adding a motion library. Put all timing in shared tokens: 80/150/250/400 ms, hero hold 7 s and crossfade 1.5 s. Reserve chart, map, hero and viewer space. Stagger at most six rows by 40 ms. Draw only real routes, curves and SHAP values. A failed image decode keeps the current image. Use inert/hidden on collapsed contents and pause toast timers on focus/hover. Reduced motion turns off JS timers, zoom, stagger and camera interpolation. Reset and cancel pending animations and data fetches when selection changes. Record exceptions such as grid-row expansion and verify the layout cost.

Use timers and browser media emulation for slideshow pause/resume and reduced motion. Record performance traces for hero, panel expansion and route animation, check long tasks and layout-shift entries against CLS <0.1. Distinguish measured lab results from field Web Vitals. Document actual measurements in docs/redesign/motion.md. Include a textual alternative for charts and map routes; status announcements must identify results, validation failures and completion without narrating decorative motion.

## Baseline and approval

The Phase 0 branch starts from the running integrated app. Current verification: 54 backend tests passed (one Starlette deprecation warning), TypeScript and Vite production build passed, and 14 Chromium tests passed on port 8128. Commands: npm ci --prefer-offline, npm run build, python -B -m pytest -q, IARA_TEST_PORT=8128 npm run test:browser -- --workers=2 --reporter=line (set the variable in the environment on Windows). These results cover existing behavior. The redesign acceptance matrix above is pending.

Each subsequent phase report will list changed files, delivered behavior, preserved workflows and evidence, open work, actual test outcomes and decisions needed. For now, written approval of the audit and plan is the sole implementation gate. The manuscript, licensed assets and restricted Maps configuration can be handled in their respective phases.
