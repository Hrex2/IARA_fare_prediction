import asyncio

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from backend.config import AppSettings
from backend.security import ApiSecurityMiddleware


def security_app(**values):
    settings = AppSettings.from_env(values)
    app = FastAPI()
    app.add_middleware(ApiSecurityMiddleware, settings=settings)

    @app.get("/api/read")
    async def read():
        return {"ok": True}

    @app.post("/api/write")
    async def write(request: Request):
        return {"size": len(await request.body())}

    return app


def test_development_rate_limit_is_off_by_default():
    settings = AppSettings.from_env({})
    assert settings.rate_limit_enabled is False
    assert TestClient(security_app()).get("/api/read").status_code == 200


def test_rate_limit_returns_429_retry_after_and_ignores_untrusted_forwarded_ips():
    app = security_app(IARA_RATE_LIMIT_ENABLED="true", IARA_RATE_LIMIT_REQUESTS_PER_MINUTE="1")
    with TestClient(app, client=("127.0.0.1", 9000)) as client:
        first = client.get("/api/read", headers={"X-Forwarded-For": "198.51.100.1"})
        second = client.get("/api/read", headers={"X-Forwarded-For": "203.0.113.20"})
    assert first.status_code == 200
    assert second.status_code == 429
    assert second.json() == {"detail": "Too many requests. Please retry shortly."}
    assert int(second.headers["retry-after"]) >= 1


def test_trusted_proxy_uses_nearest_untrusted_hop_not_leftmost_spoof():
    app = security_app(IARA_RATE_LIMIT_ENABLED="true", IARA_RATE_LIMIT_REQUESTS_PER_MINUTE="1",
                       IARA_TRUSTED_PROXY_CIDRS="127.0.0.1/32")
    with TestClient(app, client=("127.0.0.1", 9000)) as client:
        first = client.get("/api/read", headers={"X-Forwarded-For": "192.0.2.123, 198.51.100.7"})
        second = client.get("/api/read", headers={"X-Forwarded-For": "203.0.113.8, 198.51.100.7"})
        third = client.get("/api/read", headers={"X-Forwarded-For": "203.0.113.8, 198.51.100.8"})
    assert first.status_code == 200
    assert second.status_code == 429
    assert third.status_code == 200


def test_query_and_body_limits_reject_oversized_requests():
    app = security_app(IARA_MAX_API_QUERY_BYTES="8", IARA_MAX_API_BODY_BYTES="4")
    with TestClient(app, client=("127.0.0.1", 9000)) as client:
        query = client.get("/api/read?this-query-is-too-long")
        body = client.post("/api/write", content=b"12345", headers={"Content-Type": "application/json"})
        get_body = client.request("GET", "/api/read", content=b"12345")
        declared = client.post("/api/write", content=b"", headers={"Content-Length": "5"})
    assert query.status_code == 414
    assert body.status_code == 413
    assert declared.status_code == 413


def test_api_route_classes_keep_health_exempt_and_limit_expensive_work_separately():
    assert ApiSecurityMiddleware._group("/api/health") is None
    assert ApiSecurityMiddleware._group("/api/fares") == "compute"
    assert ApiSecurityMiddleware._group("/api/examples/42/reveal") == "compute"
    assert ApiSecurityMiddleware._group("/api/explanations/shap") == "explanation"
    assert ApiSecurityMiddleware._group("/api/explanations/lime") == "explanation"
    assert ApiSecurityMiddleware._group("/api/research/artifacts/model") == "general"


def test_explanation_concurrency_cap_rejects_overlapping_work():
    settings = AppSettings.from_env({"IARA_RATE_LIMIT_ENABLED": "true", "IARA_EXPLANATION_CONCURRENCY": "1"})
    entered = asyncio.Event()
    release = asyncio.Event()
    calls = 0

    async def app(scope, receive, send):
        nonlocal calls
        calls += 1
        entered.set()
        await release.wait()
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"ok"})

    middleware = ApiSecurityMiddleware(app, settings)

    async def invoke():
        messages = [{"type": "http.request", "body": b"{}", "more_body": False}]
        output = []

        async def receive():
            return messages.pop(0) if messages else {"type": "http.disconnect"}

        async def send(message):
            output.append(message)

        scope = {"type": "http", "method": "POST", "path": "/api/explanations/shap",
                 "query_string": b"", "headers": [], "client": ("192.0.2.2", 1000)}
        await middleware(scope, receive, send)
        return output

    async def exercise():
        first_task = asyncio.create_task(invoke())
        await entered.wait()
        second = await invoke()
        release.set()
        first = await first_task
        return first, second

    first, second = asyncio.run(exercise())
    assert calls == 1
    assert first[0]["status"] == 200
    assert second[0]["status"] == 429
    assert (b"retry-after", b"2") in second[0]["headers"]






def test_sliding_window_reopens_after_configured_window(monkeypatch):
    from backend import security

    now = [100.0]
    monkeypatch.setattr(security.time, "monotonic", lambda: now[0])
    app = security_app(IARA_RATE_LIMIT_ENABLED="true", IARA_RATE_LIMIT_REQUESTS_PER_MINUTE="1",
                       IARA_RATE_LIMIT_WINDOW_SECONDS="60")
    with TestClient(app, client=("127.0.0.1", 9000)) as client:
        assert client.get("/api/read").status_code == 200
        assert client.get("/api/read").status_code == 429
        now[0] = 160.0
        assert client.get("/api/read").status_code == 200
