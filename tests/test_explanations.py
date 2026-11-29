from datetime import date, timedelta

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend import research
from backend.main import app

client = TestClient(app)
PATH = "/api/explanations/booking-time"
JOURNEY = dict(origin="Delhi", destination="Mumbai", cabin="Economy",
               searched="2026-11-28", departure="2026-12-04")


def selection(journey):
    options = client.get("/api/fares", params=journey).json()["options"]
    return next(option for option in options if option["fare"] > options[0]["fare"])


@pytest.mark.parametrize("lead", [3, 1, 6, 40])
@pytest.mark.parametrize("replay", [False, True])
def test_scenarios_use_one_fixed_row(monkeypatch, lead, replay):
    journey = dict(JOURNEY)
    if replay:
        journey.update(searched="2023-01-15", departure="2023-01-21")
    option = selection(journey)
    compared = date.fromisoformat(journey["departure"]) - timedelta(days=lead)
    row = research.catalog().loc[lambda df: df.row_id == option["optionId"], research.FEATURES].copy()
    row["Days_left"] = 6
    expected = pd.concat([row, row.assign(Days_left=lead)], ignore_index=True)
    direct = research.model().predict(expected)
    calls = []

    def capture(frame):
        calls.append(frame.copy())
        return research.model().predict(frame)

    monkeypatch.setattr(research, "predict", capture)
    result = client.post(PATH, json={**journey, "option_id": option["optionId"],
                                     "comparison_date": compared.isoformat()})
    assert result.status_code == 200
    data = result.json()
    assert len(calls) == 1
    pd.testing.assert_frame_equal(calls[0], expected)
    assert data["original"] == {"fare":direct[0], "days":6, "date":journey["searched"]}
    assert data["comparison"] == {"fare":direct[1], "days":lead, "date":compared.isoformat()}
    assert data["difference"] == direct[1] - direct[0]
    assert data["original"]["fare"] == option["fare"]


def test_original_selection_survives_reordering_and_comparison_on_replay_date(monkeypatch):
    journey = dict(JOURNEY, searched="2023-01-16", departure="2023-01-21")
    option = selection(journey)
    payload = dict(**journey, option_id=option["optionId"], comparison_date="2023-01-15")
    original = research.reference_options
    calls = []
    def reordered(*args):
        calls.append(args[3])
        return original(*args).iloc[::-1]
    monkeypatch.setattr(research, "reference_options", reordered)
    response = client.post(PATH, json=payload)
    assert response.status_code == 200 and response.json()["original"]["fare"] == option["fare"]
    assert calls == [date(2023, 1, 16)]


def test_errors(monkeypatch):
    option = selection(JOURNEY)
    payload = dict(**JOURNEY, option_id=option["optionId"], comparison_date="2026-12-01")
    for field in ("searched", "comparison_date"):
        for invalid in ("2026-12-04", "2026-10-24"):
            assert client.post(PATH, json={**payload, field:invalid}).status_code == 422
    assert client.post(PATH, json={**payload,"option_id":-1}).status_code == 404
    original = research.reference_options
    monkeypatch.setattr(research, "reference_options", lambda *args: pd.concat([original(*args)]*2))
    assert client.post(PATH,json=payload).status_code == 409
