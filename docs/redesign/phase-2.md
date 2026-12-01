# Phase 2 · traveler navigation

Phase 1 added one runtime dependency, `@fontsource-variable/jetbrains-mono@^5.3.0`, to self-host the monospace font used for code and preformatted text. DM Sans, Manrope, Lucide and the rest of the runtime dependencies already existed. Phase 2 adds no packages.

## Shell and routing

Canonical documents are Home (/), Explore (/explore), Experiment (/research), Research paper (/research/paper), Explain (/explain) and Watches (/watches). Legacy hash entry points resolve to the same canonical pages. The evaluation link targets /research#evaluation. In-app navigation preserves the existing parent-owned draft, submitted search and option selection. A full reload fetches the app anew. Research remembers the selected section in session storage. A direct URL takes precedence.

The mobile header keeps a contextual shortcut alongside the menu. The menu opens a native modal drawer with keyboard dismissal and focus restoration. Skip to content bypasses the header. Page changes focus the new heading or requested section. The global footer links to the stored run evaluation and dataset source. On supported browsers the page content crossfades with a 100 ms exit and 150 ms entrance. Browsers without native view transitions use an entrance fade. Reduced motion skips the effect. Connectivity announcements and retry operate within the loaded app.

FastAPI serves the five non-root document routes above with GET when the production build exists. A missing extensionless HTML document gets the shell and HTTP 404. Missing API and asset requests retain their original error handling. No JSON endpoint was added and no model or pipeline change is required.

## Research materials

The IEEE manuscript is unavailable. The paper page states this explicitly and links to the held-out experiment. The following is a plan for later editorial and code-viewer phases. Source files are in the original project workspace, separate from the Git checkout. Cell references below use zero-based notebook indices. Only use a result after tracing it to a saved output or research export. A missing output gets an unavailable label.

| Notebook | Experiment question | Explainable Code section and intended flow |
|---|---|---|
| Airfare_Corrected_Research | How were candidate estimators compared? | Training-only tuning, §4 (cell 9 heading): split → tune on training rows → compare candidates. |
| 01_Existing_Model_Research | Where do existing models have historical support? | S08 (18): observed features → support groups → subgroup evidence. |
| 02_Dataset_Audit_and_Research_Diagnostics | How does composition affect comparisons? | D03 (7): group counts → class standardization → comparison. |
| 03_Validation_and_Information_Availability | What does each extra input contribute under group-disjoint evaluation? | §§2, 5, 6 (5, 11, 13): freeze partitions → order inputs → evaluate and export. Cross-link the actual Stage 3 L7 runtime entry. |
| 04_Absolute_and_Relative_Risk_Modelling | Which cases receive a risk warning? | R09 (13): calibration scores → frozen thresholds → screening. |
| 05_Adaptive_Information_Acquisition | How do adaptive policies trade input cost for error? | A02 and A03–07 (3, 5): align by row ID → validate policies → select. |
| 06_Value_of_Information_and_Adaptive_Optimisation | When does another input have value? | V02–03 and V08 (4, 12): out-of-fold targets → prefix gains → stopping policy. |
| 07A_Algorithm_Robustness_Comparison | Does the feature comparison persist under CatBoost? | B05 (12): disjoint groups → folds → out-of-fold predictions. |
| 07B_CatBoost_Adaptive_IARA | How does a validation-selected CatBoost policy transfer? | C08–09 (14, 17): select → freeze → apply to calibration and evaluation. |
| 08B_Independent_IARA_Replication | What replicates under an independent evaluation? | F13–14 (26, 28): inspect group overlap → paired flight-group bootstrap. |
| 08C_Cross_Dataset_Research_Comparison | Which cross-dataset comparisons share an acquisition budget? | G06 (11): match cost → construct randomized mixtures → compare strategies. |

For each section, pin the notebook file hash, cell ID/index, source line range and relevant export. Extract snippets as text at build time. Link a separate authored diagram to the corresponding branch or transformation in each excerpt. Use code review and rendering tests before publishing. Keep alternative models clearly labeled as research comparisons. No notebook executes in the browser or replaces the current estimator.

## Phase 3 hero asset request

| Slot | Subject | Composition |
|---|---|---|
| 1 · Initial image | Commercial aircraft at a gate or on the apron | Aircraft toward the right, quieter left half behind the heading, useful mobile center crop. |
| 2 · Second slide | Commercial aircraft climbing after takeoff | Aircraft and both wings inside the safe crop; sky for the text overlay. |
| 3 · Third slide | Airliner on approach or taxiing | Distinct angle, uncluttered background, no prominent people or livery. |

For **each** slot, source a licensed original at least 2560 px wide with room for a 16:9 crop. Deliver 1280×720, 1920×1080 and 2560×1440 in AVIF, WebP and JPEG, around quality 70 subject to visual inspection. Record photographer, source URL, licence and verification date. Check contrast after the navy scrim at all four breakpoints. Phase 3 will preload slot 1, decode subsequent slides before switching, and offer a static first image for reduced motion. No photos were downloaded for Phase 2.
