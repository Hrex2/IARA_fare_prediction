from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import httpx
import pytest
from fastapi.testclient import TestClient

from backend import flight_search as flights, research
from backend.main import app

client = TestClient(app)
INDIA = ZoneInfo("Asia/Kolkata")


def criteria():
    sample = research.catalog().iloc[0]
    departure = datetime.now(INDIA).date() + timedelta(days=10)
    return {"origin": sample.Source, "destination": sample.Destination, "cabin": sample.Class,
            "departure": departure.isoformat(), "adults": 1, "non_stop": False, "currency": "INR"}


def provider_body(args, **overrides):
    departure = datetime.fromisoformat(args["departure"] + "T08:00:00+05:30")
    body = {"adults": int(args.get("adults", 1)), "options": [{"origin": args["origin"], "destination": args["destination"],
        "airline": research.catalog().iloc[0].Airline, "flight_number": "AI123",
        "departure_at": departure.isoformat(), "arrival_at": (departure + timedelta(hours=2)).isoformat(),
        "duration_minutes": 120, "stops": 0, "cabin": args["cabin"], "currency": "INR",
        "fare": 5200.0, "baggage": "15 kg", "external_url": "https://www.google.com/travel/flights"}]}
    body["options"][0].update(overrides)
    return body


class StreamResponse:
    def __init__(self, response):
        self.response = response
    def __enter__(self):
        return self.response
    def __exit__(self, *_):
        self.response.close()


def streamed(method, url, body=None, *, content=None):
    request = httpx.Request(method, url)
    response = httpx.Response(200, request=request, json=body) if content is None else httpx.Response(200, request=request, content=content)
    return StreamResponse(response)


def test_live_search_validation_and_missing_configuration_do_not_predict(monkeypatch):
    args = criteria()
    monkeypatch.delenv("IARA_FLIGHT_SEARCH_ENABLED", raising=False)
    monkeypatch.setattr(research, "predict", lambda *_: pytest.fail("no inference without provider results"))
    response = client.get("/api/flights/search", params=args)
    assert response.status_code == 503
    assert "no approved provider" in response.json()["detail"]
    assert client.get("/api/flights/search", params={**args, "currency": "USD"}).status_code == 422
    assert client.get("/api/flights/search", params={**args, "origin": "Unknown City"}).status_code == 422
    assert client.get("/api/flights/search", params={**args, "departure": "2000-01-01"}).status_code == 422


def test_enabled_provider_with_missing_configuration_fails_closed(monkeypatch):
    args = criteria()
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_ENABLED", "true")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_URL", "https://provider.example/search")
    monkeypatch.delenv("IARA_FLIGHT_SEARCH_PROVIDER", raising=False)
    response = client.get("/api/flights/search", params=args)
    assert response.status_code == 503
    assert "configuration is incomplete" in response.json()["detail"]


def test_adapter_normalizes_live_fields_and_separates_model_estimate(monkeypatch):
    args = criteria()
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_ENABLED", "true")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_URL", "https://provider.example/search")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_PROVIDER", "Approved Test Provider")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_TOKEN", "server-only-secret")
    captured = []

    def stream(method, url, *, params, headers, timeout):
        captured.append((method, url, params, headers, timeout))
        return streamed(method, url, provider_body(args))

    monkeypatch.setattr(flights.httpx, "stream", stream)
    result = client.get("/api/flights/search", params=args)
    assert result.status_code == 200
    body = result.json()
    assert body["provider"] == "Approved Test Provider"
    assert body["options"][0]["fare"] == 5200
    assert body["options"][0]["modelEstimate"] is not None
    assert body["options"][0]["departureAt"].startswith(args["departure"])
    assert body["options"][0]["externalUrl"].startswith("https://www.google.com/")
    assert captured[0][3] == {"Authorization": "Bearer server-only-secret"}
    assert captured[0][4] == 5
    assert "server-only-secret" not in result.text

    two_adults = {**args, "adults": 2}
    monkeypatch.setattr(flights.httpx, "stream", lambda method, url, **kwargs: streamed(method, url, provider_body(two_adults)))
    monkeypatch.setattr(research, "predict", lambda *_: pytest.fail("model does not support multi-adult fares"))
    multi = client.get("/api/flights/search", params=two_adults)
    assert multi.status_code == 200
    assert multi.json()["options"][0]["modelEstimate"] is None
    assert "one adult" in multi.json()["options"][0]["modelUnavailableReason"]


@pytest.mark.parametrize("failure", ["timeout", "invalid-json", "invalid-fields"])
def test_provider_failures_return_unavailable_without_leaking_details(monkeypatch, failure):
    args = criteria()
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_ENABLED", "true")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_URL", "https://provider.example/search")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_PROVIDER", "Test")

    def stream(method, url, **kwargs):
        if failure == "timeout":
            raise httpx.ReadTimeout("private endpoint details")
        if failure == "invalid-json":
            return streamed(method, url, content=b"not-json")
        return streamed(method, url, {"adults": 1, "options": [{"fare": -5}]})

    monkeypatch.setattr(flights.httpx, "stream", stream)
    response = client.get("/api/flights/search", params=args)
    assert response.status_code == 503
    assert "temporarily unavailable" in response.json()["detail"]
    assert "private endpoint" not in response.text


def test_adapter_filters_mismatch_and_drops_untrusted_external_urls(monkeypatch):
    args = criteria()
    provider = flights.NormalizedHttpProvider("https://provider.example", "Test", None)
    body = provider_body(args, external_url="https://evil.example/pay")
    body["options"].append({**body["options"][0], "destination": "Chennai", "external_url": None})
    monkeypatch.setattr(flights.httpx, "stream", lambda method, url, **kwargs: streamed(method, url, body))
    parsed = flights.SearchCriteria(**args)
    found = provider.search(parsed)
    assert len(found) == 1
    assert found[0].external_url is None


def test_valid_empty_provider_result_returns_empty_options(monkeypatch):
    args = criteria()
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_ENABLED", "true")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_URL", "https://provider.example/search")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_PROVIDER", "Test")
    body = {"adults": 1, "options": []}
    monkeypatch.setattr(flights.httpx, "stream", lambda method, url, **kwargs: streamed(method, url, body))
    result = client.get("/api/flights/search", params=args)
    assert result.status_code == 200
    assert result.json()["options"] == []
    assert result.json()["status"] == "available"


def test_provider_passenger_count_must_match_criteria(monkeypatch):
    args = {**criteria(), "adults": 2}
    body = provider_body(args)
    body["adults"] = 1
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_ENABLED", "true")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_URL", "https://provider.example/search")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_PROVIDER", "Test")
    monkeypatch.setattr(flights.httpx, "stream", lambda method, url, **kwargs: streamed(method, url, body))
    response = client.get("/api/flights/search", params=args)
    assert response.status_code == 503


@pytest.mark.parametrize("value,expected", [
    ("https://www.google.com/travel/flights", True),
    ("https://google.com", False),
    ("http://google.com", False),
    ("https://google.com.evil.example", False),
    ("https://user@google.com", False),
])
def test_external_url_host_validation(value, expected):
    assert flights.trusted_external_url(value) is expected


def test_flight_search_uses_compute_rate_limit_group():
    from backend.config import AppSettings
    from backend.security import ApiSecurityMiddleware
    assert ApiSecurityMiddleware._group("/api/flights/search") == "compute"
    settings = AppSettings.from_env({"IARA_COMPUTE_LIMIT_REQUESTS_PER_MINUTE": "1"})
    middleware = ApiSecurityMiddleware(app, settings)
    assert middleware._allow("client", "compute")[0] is True
    allowed, retry_after = middleware._allow("client", "compute")
    assert allowed is False and retry_after > 0


def test_provider_response_size_limit(monkeypatch):
    args = criteria()
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_ENABLED", "true")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_URL", "https://provider.example/search")
    monkeypatch.setenv("IARA_FLIGHT_SEARCH_PROVIDER", "Test")
    def stream(method, url, **kwargs):
        return streamed(method, url, content=b" " * 2_000_001)
    monkeypatch.setattr(flights.httpx, "stream", stream)
    response = client.get("/api/flights/search", params=args)
    assert response.status_code == 503
    assert "temporarily unavailable" in response.json()["detail"]


def test_unknown_live_airline_has_no_model_prediction(monkeypatch):
    args = criteria()
    departure = date.fromisoformat(args["departure"])
    option = flights.ProviderOption.model_validate(provider_body(args)["options"][0] | {"airline": "Unknown Carrier"})
    estimate, reason = flights.prediction_for(flights.SearchCriteria(**args), option)
    assert estimate is None
    assert "not represented" in reason
