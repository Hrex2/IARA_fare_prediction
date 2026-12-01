# Phase 1 · design foundations

The shared palette, spacing, typography, target size, radius, shadow and timing scale live in `src/styles/tokens.css`. DM Sans, Manrope and JetBrains Mono load locally with font-display swap. Alert and destructive text use a darker red than the decorative error swatch. Night surfaces inherit a brighter focus outline. The pale border token is for surfaces; interactive boundaries use the darker control edge.

## Contrast

Computed sRGB relative luminance, with contrast equal to (lighter + 0.05) / (darker + 0.05). The Chromium foundation test checks the resolved token pairs at runtime. The minimum for ordinary text is 4.5:1 and for essential interface boundaries is 3:1.

| Use | Foreground / background | Ratio |
|---|---|---:|
| Primary text / white | #101e35 / #ffffff | 16.68:1 |
| Primary text / page | #101e35 / #f4f7fb | 15.52:1 |
| Secondary / white | #566275 / #ffffff | 6.18:1 |
| Secondary / page | #566275 / #f4f7fb | 5.75:1 |
| White / primary action | #ffffff / #183451 | 12.74:1 |
| White / destructive action | #ffffff / #922e36 | 7.88:1 |
| Error / status background | #922e36 / #f4f7fb | 7.33:1 |
| Estimate badge | #0b7285 / #ddf3f7 | 4.85:1 |
| Historical badge | #8a5a00 / #fbefd8 | 5.20:1 |
| Verified badge | #0b6b4c / #d9f2e8 | 5.53:1 |
| Control edge / white | #667588 / #ffffff | 4.70:1 |
| Focus / page | #0b7285 / #f4f7fb | 5.20:1 |
| Night focus / aviation navy | #19bbd0 / #183451 | 5.49:1 |

This matrix applies to the foundation palette. Photography overlays, per-page states and production map imagery require measurements when those pages are built.

## Components and motion

- Search and Research use shared native React controls, preserving field refs, labeling, constraint validation, form submission and keyboard behavior. Disclosures use native details/summary and expose their contents immediately. The research metrics table has a focusable, separately named horizontal scrolling region. Fare badges use a symbol and text for each provenance. Explore renders the verified badge only inside the existing successful quote branch.
- Button press uses transform and the 80 ms instant token. Focus uses an immediate 2 px outline offset by 2 px. A native dialog provides modal inertness, Escape dismissal and focus restoration for both centered and edge placements. Entrance uses opacity and transform for 250 ms. Closing returns focus immediately. The fixture exercises these primitives without adding a new production route.
- The shared hooks subscribe to live reduced-motion and visibility changes. JavaScript consumers can read millisecond tokens through motionMs. Reduced motion sets the entire timing scale, including hero timing and stagger, to zero and suppresses CSS transitions and animations. This phase introduces no slideshow, page transition, chart animation, forecast or new network request.
- The component rollout is incremental. Page-specific tabs, charts, toasts, upload progress and FileDrop will be integrated and tested with their consuming phases. Hero timing, offscreen pause, map traces, and chart CLS measurements require those features. A full-site accessibility certification and field performance measurements remain outstanding.

## Reproduction

Use the project's Python 3.12 environment on PATH. Run `npm.cmd ci`, `npm.cmd run build`, `python -B -m pytest -q`, and `npm.cmd run test:browser -- --workers=2 --reporter=line`. Set `IARA_TEST_PORT=8128` for the isolated production browser server. The dialog and hook tests also start an ephemeral loopback Vite fixture. Keyboard and reduced-motion search tests run on the built application.

The IEEE manuscript was not located in the integrated checkout, supplied template ZIP, or the local IARA research archives inspected. The Stage 8C IEEE primary-results table, generic conference template and WeatherGuard manuscripts are separate artifacts. No paper content has been imported.

Phase 1 results: 54 backend tests passed (one Starlette deprecation warning), TypeScript and Vite production build passed, and 19 Chromium tests passed, including all 14 inherited cases. The five new cases cover centered and edge dialog keyboard operation, live motion and visibility preferences, reduced-motion search validation, and 13 palette pairs.
