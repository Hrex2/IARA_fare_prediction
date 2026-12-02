import logging

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.config import AppSettings
from backend.main import app, unexpected_error


def test_health_check_is_available():
    response = TestClient(app).get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_lifespan_migrates_and_loads_core_assets_before_health(monkeypatch):
    from backend import main

    calls = []
    monkeypatch.setattr(main, "migrate_observations", lambda: calls.append("migration"))
    monkeypatch.setattr(main.r, "catalog", lambda: calls.append("catalog"))
    monkeypatch.setattr(main.r, "metrics", lambda: calls.append("metrics"))
    monkeypatch.setattr(main.r, "model", lambda: calls.append("model"))

    with TestClient(app) as client:
        assert calls == ["migration", "catalog", "metrics", "model"]
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_settings_separate_development_and_production_defaults():
    development = AppSettings.from_env({})
    production = AppSettings.from_env({"IARA_ENV": "production", "IARA_PUBLIC_DEMO": "true", "IARA_RATE_LIMIT_ENABLED": "true", "IARA_CORS_ORIGINS": "https://iara.example"})
    assert development.environment == "development"
    assert development.log_level == "DEBUG"
    assert development.cors_origins == ()
    assert production.environment == "production"
    assert production.log_level == "INFO"
    assert production.cors_origins == ("https://iara.example",)
    assert production.public_demo is True


@pytest.mark.parametrize("values", [
    {"IARA_ENV": "staging"},
    {"IARA_CORS_ORIGINS": "https://iara.example/app"},
    {"IARA_ENV": "production", "IARA_PUBLIC_DEMO": "true", "IARA_RATE_LIMIT_ENABLED": "true", "IARA_CORS_ORIGINS": "http://iara.example"},
    {"IARA_ENV": "production", "IARA_PUBLIC_DEMO": "false"},
    {"IARA_ENV": "production", "IARA_PUBLIC_DEMO": "true"},
    {"IARA_RATE_LIMIT_ENABLED": "yes"},
    {"IARA_TRUSTED_PROXY_CIDRS": "not-a-network"},
    {"IARA_MAX_API_BODY_BYTES": "0"},
    {"IARA_ENV": "production", "IARA_PUBLIC_DEMO": "yes"},
    {"IARA_LOG_LEVEL": "TRACE"},
])
def test_invalid_settings_fail_closed(values):
    with pytest.raises(ValueError):
        AppSettings.from_env(values)


def test_unexpected_errors_return_generic_detail_and_do_not_log_error_text(caplog):
    test_app = FastAPI()
    test_app.add_exception_handler(Exception, unexpected_error)
    path = "/api/test-internal-error"
    async def broken():
        raise RuntimeError("private-provider-token")
    test_app.add_api_route(path, broken, methods=["GET"])
    caplog.set_level(logging.ERROR, logger="iara.api")
    response = TestClient(test_app, raise_server_exceptions=False).get(path)
    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error."}
    assert "private-provider-token" not in caplog.text
