# Authentication and access-control decision

## Current state and risk

IARA has no authentication. The watch API currently assigns every request the constant owner `local-test-user`; list, cancel, and delivery routes are not user-isolated. The records are fixture/demo data today, but this is not a safe personal-data boundary. A public deployment must not expose the current watch routes as if they were private. Fare search and SHAP/LIME can also be invoked repeatedly without identity or rate limiting, which creates CPU-abuse risk.

## Options

| Option | Scope | Complexity and effort | Security and hosting implications | Cost and maintenance |
| --- | --- | --- | --- | --- |
| **A — Public research application** | Public archive-backed search, research, insights, and model explanations. No personal watch or preference state. | Lowest; primarily disable watch write/list/delivery routes and apply request limits to expensive endpoints. | Public data stays public. Guard mutation routes. Apply rate limits at a trusted edge or in the API; do not trust arbitrary forwarded-IP headers. | Lowest hosting cost. No account database or password-reset operation. Monitor abuse and quotas. |
| **B — Lightweight authentication** | User accounts and private watches; minimal profile fields. | Moderate; add account identity, session lifecycle, verification, password recovery, CSRF defense, and data migration. | Use a maintained identity service or audited password hashing such as Argon2id; secure `HttpOnly`, `Secure`, `SameSite` cookies; enforce owner checks on every watch read/write; protect POST actions; rate-limit sign-in and recovery. Email verification/reset introduces a delivery dependency. | Moderate development and ongoing account-recovery/support work; a managed identity/email service may add per-user or usage charges. |
| **C — Full account application** | User profiles, preferences, notification settings, account-specific history and administration. | Highest; requires user lifecycle, role/permission model, audit events, deletion/export, schema ownership and migrations. | Use a shared service database such as PostgreSQL before splitting web and worker processes. Add admin MFA/RBAC, retention policy, backups and incident response. | Highest initial and long-term maintenance; database, identity, email, and delivery costs grow with use. |

## Recommendation

Choose **Option A for an initial public research launch**, and disable the present watch routes and shared local sink for public traffic. Keep expensive prediction/explanation endpoints rate-limited. This is the smallest safe scope because fare watches currently have one shared test identity and no actual delivery. If personal watches are a launch requirement, choose **Option B before exposing them**; do not treat the shared `local-test-user` as authentication. Option C is not justified until user-specific preferences, notification controls, and administration are approved.

No account or authentication code is implemented by this decision. Turning off the watch routes in a public deployment, adding rate limits, choosing a session/identity implementation, and approving an email provider require a separate reviewed change. No provider or service has been configured.
