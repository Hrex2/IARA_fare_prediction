# IARA staging deployment readiness report

**Assessment date:** 2 December 2026
**Status:** Local staging preparation only. No Render service was created or deployed.

## Decision

Staging deployment is **BLOCKED pending explicit account and cost authorization** and Render-side blueprint validation. The Phase 9 prompt requires authorization for the Render account, service creation, and spend. This workspace has no verified Render account access or approval. The source changes have now been reviewed and are being committed on `codex/redesign-audit`; no push, blueprint sync, service creation, deployment, or hosted request had been made at the time of this assessment.

Phase 8 is **not fully complete**. The Phase 8 initial audit is recorded in [phase8-initial-audit.md](phase8-initial-audit.md); Phase 8's full end-to-end and accessibility review has not been completed. Local checks below are readiness evidence only and do not substitute for its missing scope.

## Initial source and Git audit

- Branch: `codex/redesign-audit`.
- HEAD: `ba44dbc` (`docs(deployment): add public demo launch checklist`), 11 commits ahead of `origin/codex/redesign-audit` at audit time.
- Staged diff: none. Unstaged Phase 7 and follow-up Phase 8 edits remain in the worktree. Do not push or deploy them until reviewed and committed with the repository's required detailed commit body.
- The separate `design/home-fare-search` worktree was not changed.
- Phase 7 live flight search remains disabled. No provider results or fabricated flight offers are used.

## Prepared staging configuration

[render.staging.yaml](../../render.staging.yaml) defines a distinct `iara-staging` Docker web service and `iara-staging-observations` disk. It uses the already proposed Singapore region, `0.5c-512mb` plan, 1 GB disk mounted at `/var/data`, `/api/health`, one service instance, `autoDeployTrigger: off`, public-demo mode, API limits, same-origin CORS, and `IARA_FLIGHT_SEARCH_ENABLED=false`. The existing `render.yaml` and proposed production service names were not changed for staging.

Current Render documentation lists Singapore as a service region, the 0.5 CPU / 512 MB plan at $7/month, disk storage at $0.25/GB-month, and snapshot storage at $0.08/GB-month. A continuously running staging instance plus 1 GB disk is therefore nominally about $7.25/month before snapshot storage, taxes, usage, or account-specific terms. Pricing and availability must be checked in the authorized workspace at approval time. [Render pricing](https://render.com/pricing), [compute plans](https://render.com/docs/compute-plans), [regions](https://render.com/docs/regions), [persistent disks and snapshots](https://render.com/docs/disks).

The account, target service ownership/name availability, plan eligibility, actual budget, disk availability, and account-level blueprint validation were **not inspected**. The Render CLI is not installed in this environment. YAML received a source review but no Render Blueprint validation. Do not sync this blueprint until the workspace/account and billable configuration are explicitly approved.

## Environment and safety configuration

- `IARA_ENV=production`, `IARA_PUBLIC_DEMO=true`, and `IARA_RATE_LIMIT_ENABLED=true` are required by the production configuration.
- `IARA_OBSERVATIONS_DB=/var/data/observations.sqlite3` points at the mounted disk. Startup runs the idempotent migration. `backend.observations.migrate()` creates the database parent if absent; normal SQLite file permissions are inherited from the service runtime and were not observed on a hosted disk.
- `IARA_CORS_ORIGINS` is empty for the same-origin frontend/API deployment. Add only exact approved HTTPS origins if the architecture changes.
- `IARA_FLIGHT_SEARCH_ENABLED=false`; no live provider credentials or fares are required. Google Flights remains an external link.
- FastAPI debug is false in production; API docs/OpenAPI are disabled by the existing configuration; unhandled errors are sanitized.
- Provider quote secrets remain unset unless a comparable provider and fare-basis contract are approved. Secrets must be entered in Render's secret environment UI, never committed or shared in chat.
- Public watch routes remain disabled, no authentication is present, and no personal watch data should be collected.

## Local verification performed

Record only checks from the final Phase 9 worktree after rerunning them:

| Check | Result |
| --- | --- |
| Backend full suite | `.venv\\Scripts\\python.exe -m pytest -q` — 119 passed, 1 Starlette/httpx deprecation warning, in 83.71s. |
| Production frontend build | `npm.cmd run build` — passed; 1,597 modules, JS 299.43 kB (93.01 kB gzip), CSS 34.82 kB (8.44 kB gzip). |
| Playwright at 2 workers | `npm.cmd run test:browser -- --workers=2 --reporter=line` — 34 passed in 3.7m. |
| `npm.cmd audit` | 0 vulnerabilities |
| `git diff --check` | Passed during final review. Git emitted only CRLF conversion notices for modified text files. |
| Docker image build | `docker build --tag iara-release:local .` — passed. |
| Docker `/api/health` and disabled live-search smoke | Passed on the final image: `/api/health` returned 200; `GET /api/flights/search?...` returned 503 with the configured-provider-unavailable message. The temporary local container was stopped and removed. |
| SQLite backup, integrity validation, restore to a separate candidate, and no-overwrite behavior | Covered by `tests/test_sqlite_ops.py`; included in the full backend run (119 passed). |
| Artifact SHA-256, ZIP member allowlist/CRC, inner checksums, notebook JSON | Passed; checked against artifact manifest and bundle |
| Credential-pattern scan | No matches across 108 text source/config/doc files; scan is heuristic, not proof that all secrets are absent |

The public research artifact tests load the distributed pickle and compare predictions against the saved Stage 3 pipeline. They also execute the notebook's supported local code cells, validate its JSON, validate CSV partition/schema, and check the download manifest. Google Colab itself was not launched. Artifact hashes and sizes matched the manifest; the ZIP contained only the model, held-out CSV, notebook, README, and checksum file. The IEEE manuscript was not found.

The prior Phase 5 Docker/resource smoke result is background evidence only, not sustained-load evidence and not a hosted result. No load test was run.

## Hosted verification

Not performed. No staging service, staging URL, deployment revision, deployment time, hosted health check, hosted browser test, hosted restart, or hosted disk persistence result exists. Local Docker smoke results must not be described as hosted verification.

## SQLite and backup readiness

- Docker and the proposed blueprint target `/var/data/observations.sqlite3`, under the persistent disk mount.
- The existing online backup utility creates a consistent copy, validates schema/integrity/foreign keys, and refuses to overwrite a destination. The restore command writes a separate candidate path.
- Tests use disposable databases only. No user or production database was used.
- No encrypted off-host backup destination, schedule, retention job, or restore exercise on a hosted service is configured. Render's automatic disk snapshots (daily, seven-day availability per current docs) are not an application backup. Production use remains blocked until an authorized encrypted off-host target, retention policy, and operational owner are selected and a recovery drill is completed.

## Security and limitations

- Local configuration preserves public-demo watch restrictions, same-origin CORS, request-size caps, process-local request limits, explanation concurrency cap, error sanitization, allowlisted artifact downloads, and HTTPS host validation for provider-supplied external URLs.
- `IARA_TRUSTED_PROXY_CIDRS` remains empty. This correctly ignores untrusted forwarding headers but may aggregate visitors behind Render's proxy into one rate-limit bucket. Render inbound proxy ranges and account behavior have not been verified; do not add guessed CIDRs.
- The rate limiter is process-local; the service is restricted to one instance and one Uvicorn worker. No high-traffic capacity claim is made.
- No authentication, always-on worker, external notification delivery, approved live fare source, production quote collection/retention permission, or sufficient real price-direction history exists.
- Recorded fares are a held-out archive snapshot dated 15 January 2023; Stage 3 outputs are model estimates; live offers remain unavailable. The downloadable CSV is held-out interpolation data, not training data.
- No account-level CORS, domain, secret, storage permission, runtime memory, or filesystem ownership was observable before service creation.

## Required manual launch steps after authorization

1. Approve a Render workspace/account, `iara-staging` service name, Singapore region, `0.5c-512mb` plan, 1 GB persistent disk, and the monthly spend including snapshot storage and any usage.
2. Complete Phase 8's outstanding audit and establish a clean, reviewed commit on an approved remote branch. Do not deploy this dirty local worktree.
3. Push that approved revision only after explicit GitHub authorization. Validate the separate `render.staging.yaml` with the authorized Render workspace and resolve any name/plan conflicts before syncing.
4. Create/sync only the staging blueprint with auto-deploy disabled; set production-mode variables through the host configuration, keep live search disabled, and verify public-demo/rate-limit protections before a manual deploy.
5. After manual deployment, record URL, commit, time, health status, and verify all Phase 9 hosted page/API/download/security checks at 1440, 1024, 768, 390, and 320 px. Use only synthetic data for persistence/restart tests.
6. Do not use personal watch data. Configure and test encrypted off-host backup and recovery before any production data is retained.

## Release readiness classifications

| Area | Status | Rationale |
| --- | --- | --- |
| Local public research demo functionality | PARTIAL | Existing features and local suites are available; final reruns are recorded below after completion. |
| Staging configuration preparation | PASS | Separate staging blueprint prepared with live search off and auto-deploy off. |
| Render account/budget authorization | BLOCKED | Not supplied or verifiable in this workspace. |
| Clean reviewed source revision | PASS (local) | Changes have been reviewed and committed on the requested branch; Render-side blueprint validation and hosted deployment remain separate steps. |
| Actual staging service and hosted verification | NOT IMPLEMENTED | No service created or deployed. |
| Live flight-data integration | BLOCKED | No approved provider, credentials, or verified coverage/terms. |
| Commercial operation | NOT READY | No user authentication, personal-data ownership, scheduled worker, external delivery, production backup system, or commercial provider agreements. |
