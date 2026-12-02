import pytest
from fastapi.testclient import TestClient

from backend import insights, research
from backend.main import app


@pytest.fixture
def client():
    return TestClient(app)


def test_schema_filters_and_single_date_provenance(client):
    response = client.get("/api/insights/airline-fares", params={
        "source": "Delhi", "destination": "Mumbai", "cabin": "Economy",
    })
    assert response.status_code == 200
    body = response.json()
    assert body["observationDate"] == "2023-01-15"
    assert body["currency"] == "INR"
    assert body["partition"] == "held-out interpolation"
    assert body["daysRange"] == {"minDays": 1, "maxDays": 40}
    assert body["filters"] == {"source": "Delhi", "destination": "Mumbai", "cabin": "Economy", "airline": None}
    assert body["airlines"]
    assert body["note"] == insights.NOTE
    assert body["series"] and body["unavailableReason"] is None
    for series in body["series"]:
        assert series["label"] == insights.SERIES_LABEL
        assert len(series["points"]) >= insights.MIN_POINTS_PER_SERIES
        assert all(set(point) == {"daysLeft", "meanFare", "medianFare", "count"} for point in series["points"])
        assert all(point["count"] >= insights.MIN_RECORDS_PER_POINT for point in series["points"])
        assert all(a["daysLeft"] < b["daysLeft"] for a, b in zip(series["points"], series["points"][1:]))


@pytest.mark.parametrize("params", [
    {"destination": "Mumbai", "cabin": "Economy"},
    {"source": "Delhi", "cabin": "Economy"},
    {"source": "Delhi", "destination": "Mumbai"},
])
def test_required_filters(client, params):
    assert client.get("/api/insights/airline-fares", params=params).status_code == 422


@pytest.mark.parametrize("params", [
    {"source": "Atlantis", "destination": "Mumbai", "cabin": "Economy"},
    {"source": "Delhi", "destination": "Mumbai", "cabin": "First Class"},
    {"source": "Delhi", "destination": "Mumbai", "cabin": "Economy", "airline": "Unknown Air"},
])
def test_unsupported_filter_values_follow_api_validation_style(client, params):
    response = client.get("/api/insights/airline-fares", params=params)
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)


def test_route_and_cabin_are_never_aggregated_together(client):
    for source, destination, cabin in [("Delhi", "Mumbai", "Economy"), ("Delhi", "Mumbai", "Business"), ("Mumbai", "Delhi", "Economy")]:
        body = client.get("/api/insights/airline-fares", params={"source": source, "destination": destination, "cabin": cabin}).json()
        assert body["filters"]["source"] == source
        assert body["filters"]["destination"] == destination
        assert body["filters"]["cabin"] == cabin
        assert all(series["airline"] in body["airlines"] for series in body["series"])


def test_five_records_and_five_distinct_lead_points_are_required(monkeypatch):
    rows = []
    for day in range(1, 6):
        rows.append({"Source": "Delhi", "Destination": "Mumbai", "Class": "Economy", "Airline": "Pass",
                     "Days_left": day, "meanFare": 4500.0, "medianFare": 4500.0, "record_count": 5})
    for day in range(1, 6):
        rows.append({"Source": "Delhi", "Destination": "Mumbai", "Class": "Economy", "Airline": "ThinPoint",
                     "Days_left": day, "meanFare": 4500.0, "medianFare": 4500.0, "record_count": 4})
    for day in range(1, 5):
        rows.append({"Source": "Delhi", "Destination": "Mumbai", "Class": "Economy", "Airline": "ThinLine",
                     "Days_left": day, "meanFare": 4500.0, "medianFare": 4500.0, "record_count": 5})
    monkeypatch.setattr(insights, "_aggregates", lambda partition: __import__("pandas").DataFrame(rows))
    monkeypatch.setattr(insights, "_supported_filters", lambda: ({"Delhi", "Mumbai"}, {"Economy"}, {"Pass", "ThinPoint", "ThinLine"}, {("Delhi", "Mumbai", "Economy"): {"Pass", "ThinPoint", "ThinLine"}}))
    response = insights.airline_fares("Delhi", "Mumbai", "Economy", 1, 40, None)
    assert [item["airline"] for item in response["series"]] == ["Pass"]
    assert len(response["series"][0]["points"]) == 5
    assert response["unavailableReason"] is None


def test_thin_group_is_http_200_with_explicit_unavailable_reason(monkeypatch, client):
    import pandas as pd
    rows = [{"Source": "Delhi", "Destination": "Mumbai", "Class": "Economy", "Airline": "Thin",
             "Days_left": day, "meanFare": 4500.0, "medianFare": 4500.0, "record_count": 5} for day in range(1, 5)]
    monkeypatch.setattr(insights, "_aggregates", lambda partition: pd.DataFrame(rows))
    monkeypatch.setattr(insights, "_supported_filters", lambda: ({"Delhi", "Mumbai"}, {"Economy"}, {"Thin"}, {("Delhi", "Mumbai", "Economy"): {"Thin"}}))
    response = client.get("/api/insights/airline-fares", params={
        "source": "Delhi", "destination": "Mumbai", "cabin": "Economy", "airline": "Thin",
    })
    assert response.status_code == 200
    assert response.json()["series"] == []
    assert response.json()["unavailableReason"]


def test_spot_check_matches_independent_raw_archive_calculation(client):
    raw = research.records("interpolation")
    rows = raw.loc[(raw.Source == "Delhi") & (raw.Destination == "Mumbai") & (raw.Class == "Economy")
                   & (raw.Airline == "Air India") & (raw.Days_left == 1), "actual_fare"]
    response = client.get("/api/insights/airline-fares", params={
        "source": "Delhi", "destination": "Mumbai", "cabin": "Economy", "airline": "Air India",
        "min_days": 1, "max_days": 1,
    })
    body = response.json()
    assert response.status_code == 200
    assert body["series"] == []  # A one-day range cannot meet the five-point series threshold.
    broad = client.get("/api/insights/airline-fares", params={
        "source": "Delhi", "destination": "Mumbai", "cabin": "Economy", "airline": "Air India",
    }).json()
    point = next(point for point in next(series for series in broad["series"] if series["airline"] == "Air India")["points"] if point["daysLeft"] == 1)
    assert point["count"] == len(rows)
    assert point["meanFare"] == pytest.approx(float(rows.mean()), abs=1e-12)
    assert point["medianFare"] == pytest.approx(float(rows.median()), abs=1e-12)


def test_extrapolation_export_is_supported_and_separate(client):
    body = client.get("/api/insights/airline-fares", params={
        "source": "Delhi", "destination": "Mumbai", "cabin": "Economy", "min_days": 41, "max_days": 50,
    }).json()
    assert body["partition"] == "held-out extrapolation"
    assert body["daysRange"] == {"minDays": 41, "maxDays": 50}
    assert all(41 <= point["daysLeft"] <= 50 for series in body["series"] for point in series["points"])
    assert client.get("/api/insights/airline-fares", params={
        "source": "Delhi", "destination": "Mumbai", "cabin": "Economy", "min_days": 40, "max_days": 41,
    }).status_code == 422


def test_read_only_path_does_not_call_prediction_or_model(monkeypatch):
    monkeypatch.setattr(research, "predict", lambda *args, **kwargs: pytest.fail("prediction must not run"))
    monkeypatch.setattr(research, "model", lambda *args, **kwargs: pytest.fail("model loading must not run"))
    body = insights.airline_fares("Delhi", "Mumbai", "Economy", 1, 40, None)
    assert body["series"]


def test_partition_aggregates_are_cached(monkeypatch):
    original = research.records
    calls = []
    def tracked(partition):
        calls.append(partition)
        return original(partition)
    insights._aggregates.cache_clear()
    monkeypatch.setattr(research, "records", tracked)
    first = insights._aggregates("interpolation")
    second = insights._aggregates("interpolation")
    assert calls == ["interpolation"]
    assert first is second
    insights._aggregates.cache_clear()
