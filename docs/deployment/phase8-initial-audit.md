# Phase 8 initial audit

Audit performed before Phase 8 code changes, 1 December 2026.

## Git and worktree state

- Expected branch: `codex/redesign-audit` — confirmed.
- Starting commit: `ba44dbc` (`docs(deployment): add public demo launch checklist`). The branch is 11 commits ahead of `origin/codex/redesign-audit`.
- No staged changes were present. The working tree contained uncommitted Phase 7 flight-discovery changes in `README.md`, `backend/main.py`, `backend/security.py`, `render.yaml`, `src/app.module.css`, `src/main.tsx`, and `tests/journey.spec.ts`, plus new `backend/flight_search.py`, `tests/test_flight_search.py`, and `docs/integrations/flight-discovery.md`.
- The separate `design/home-fare-search` worktree was not edited. Other phase worktrees are separate.
- No local change was discarded or staged as part of this audit.

## Architecture and feature inventory

- Frontend: React 19, TypeScript, Vite 6, CSS Modules, Playwright. Shared shell/navigation, Home search and estimates, Explore route/calendar, booking-time Explain, SHAP/LIME, Research and downloadable artifacts, archive Airline Insights, and a public-demo Watches unavailable state.
- Backend: FastAPI, pandas/scikit-learn, pinned direct Python dependencies. `backend/research.py::predict` loads the saved Stage 3 L7 pipeline. SQLite migrations persist observation history and local fixture watches. Docker serves the built frontend and API from one origin.
- Data classes are separated in the UI and documentation: retrospective recorded archive fares, Stage 3 model estimates, and live provider offers. Price direction is marked awaiting observation history.
- Phase 7 adds read-only `GET /api/flights/search`, disabled by default. No approved provider or provider credential is configured; Google Flights remains a search redirect, not a quote source.
- The existing Home fare form had no passenger control; the live-search panel hard-coded one adult. The provider response-size check rejected oversized payloads after they had already been buffered. Both were confirmed gaps and are addressed after this initial audit.

## Deployment and security configuration

- `render.yaml` specifies Docker, one Uvicorn worker, a 512 MiB / 0.5 CPU plan, a 1 GB persistent disk, `IARA_PUBLIC_DEMO=true`, request limiting, health check, and auto-deploy disabled.
- Public demo mode rejects watch routes. API body/query caps, process-local rate limits, error sanitization, trusted-proxy handling, fixed artifact allowlisting, and production-disabled API docs are implemented.
- `IARA_TRUSTED_PROXY_CIDRS` is empty. This prevents trusting spoofed forwarding headers, but may place visitors behind a shared proxy into one limiter bucket until authoritative proxy ranges are configured.
- There is no authentication, external notification provider, scheduled worker, configured live fare provider, or IARA-managed/off-host backup automation. The SQLite guide documents manual backup/restore and says not to store personal watch data without a safe off-host process.
- The Render account/CLI validation is already documented as requiring authorized account access; no Render service is configured.

## Research and artifact inventory

- Bundled Stage 3 model archive: `artifacts/iara-stage3-l7.zip`.
- Public Explain downloads: `artifacts/public/IARA_Stage3_L7_Random_Forest.pkl`, held-out interpolation CSV, reproducibility notebook, ZIP bundle, manifest, and SHA-256 list.
- Existing docs state that the CSV is held-out evaluation data, not training data; that loading pickle/joblib can execute code; and that the IEEE manuscript was not found. Those claims and artifact hashes require independent Phase 8 verification.
- The archive is a one-date historical snapshot; it does not establish live fare tracking or price-direction performance.

## Existing test inventory and known readiness boundaries

- Backend test files cover model parity, API validation, security, observations, watches, price direction, insights, explanations, SQLite recovery, artifacts, and flight search.
- Browser specs cover Home breakpoints, keyboard operation at 320 px, navigation, watch demo behavior, explanations, archive insights, reduced motion, downloads, and flight search.
- Existing README commands document pytest, the Vite build, and Playwright. Phase 8 will execute the requested commands and report their actual results; prior phase test totals are not substituted for current runs.
- Release is preparation only. This audit authorizes no push, Render account operation, service creation, or deployment.
