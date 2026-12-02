# Python dependency security review

**Audit date:** 1 December 2026. **Python:** 3.12.9. `requirements.txt` pins direct runtime dependencies; `requirements-dev.txt` includes runtime requirements and pins pytest. There is no Python lockfile, so transitive versions are resolved at install/build time. Findings below describe the resolver's 1 December 2026 result.

## Findings and disposition

The initial `pip-audit -r requirements.txt` found 16 rows representing eight unique advisory IDs in two packages. Several advisories are duplicated by the database's fixed-version aliases.

| Package before | Dependency type | Finding and practical impact | Change |
| --- | --- | --- | --- |
| FastAPI 0.115.12 → Starlette 0.46.2 | FastAPI direct; Starlette transitive | Seven Starlette advisories. High-risk cases include crafted `Range` requests causing quadratic CPU use in `FileResponse` (relevant to IARA's static files), form limits ignored for URL-encoded data (IARA currently accepts JSON, not forms), and UNC-path SSRF/NTLM leakage on Windows `StaticFiles` (the Render image is Linux). Other findings cover malformed Host/path interpretation and nonstandard method dispatch; the vulnerable method-dispatch case requires `HTTPEndpoint`, which IARA does not use. | Updated FastAPI to 0.165.0; its supported Starlette floor is 1.6.0. The Python 3.12 resolver selected Starlette 1.10.0, beyond the seven fixes. Existing API regression tests pass on this pair. |
| pytest 8.3.5 | Direct, test-only | PYSEC-2026-1845 / CVE-2025-71176: local temporary-directory handling can enable denial of service or privilege escalation on shared Unix hosts. It is not needed by the application at runtime. | Removed pytest from runtime `requirements.txt`; added pytest 9.0.3 to `requirements-dev.txt`, the first fixed version reported by the advisory. |
| pip 24.3.1 | Python environment bootstrap tool, not an application requirement | Six pip advisory IDs. These affect package installation behavior under crafted/malicious package-index or package conditions; pip was also present in the production image. | Pinned the installer to pip 26.3 in local setup instructions and the Docker build. The installed-environment scan is clean with this version. |

Starlette advisory details are in the [Python Packaging Advisory Database](https://github.com/pypa/advisory-database/tree/main/vulns/starlette); pytest advisories are [here](https://github.com/pypa/advisory-database/tree/main/vulns/pytest), and pip advisories [here](https://github.com/pypa/advisory-database/tree/main/vulns/pip). The `FileResponse` range issue is especially relevant because IARA serves `index.html` and Vite assets through Starlette responses. Multipart, `HTTPEndpoint`, and Windows-only findings are conditional on features or operating systems not currently used by production IARA, but upgrading the shared framework removes them rather than relying on those conditions.

## Verification

`pip-audit` was installed into a temporary Python 3.12 environment outside the repository. It was not added to application dependencies. After changes:

```powershell
$auditEnv = Join-Path $env:TEMP 'iara-pip-audit'
$testEnv = Join-Path $env:TEMP 'iara-phase5-test'
py -3.12 -m venv $auditEnv
& "$auditEnv\Scripts\python.exe" -m pip install --upgrade pip==26.3
& "$auditEnv\Scripts\python.exe" -m pip install pip-audit
& "$auditEnv\Scripts\pip-audit.exe" -r requirements-dev.txt
& "$auditEnv\Scripts\pip-audit.exe" --path "$testEnv\Lib\site-packages"
```

Use fresh, uniquely named temporary directories for these two environments (or remove only those explicitly disposable temporary directories before rerunning). The test environment is created with `py -3.12 -m venv $testEnv` followed by `pip install -r requirements-dev.txt` and `pip install --upgrade pip==26.3`.

Both commands reported **No known vulnerabilities found** on 1 December 2026. The second scan covered the clean disposable test environment after pip was upgraded to 26.3. The complete backend suite passed (**80 tests**) using FastAPI 0.165.0, Starlette 1.10.0, pytest 9.0.3, and the existing saved model artifact. One Starlette deprecation warning remains: its test-client compatibility import recommends `httpx2` instead of `httpx`; `httpx` is also used by IARA's quote adapter, so it was not removed as part of this audit.

`npm audit` reported zero vulnerabilities. No frontend packages changed.

## Maintenance note

Direct requirements are pinned but transitive requirements are not locked. The clean-environment test and audit verify the resolved set at this audit date, not every future resolution. Before deployment, regenerate a Python lock or constraints file from the chosen runtime and repeat `pip-audit` on the exact built environment.
