from fastapi.testclient import TestClient
import pytest

from backend import model_lab, research
from backend.main import app

client = TestClient(app)


def test_lab_comparison_uses_only_shared_held_out_flights():
    config = client.get("/api/model-lab").json()
    data = model_lab.example_data()
    baseline_train, baseline_test = model_lab.split_rows(data, 10)
    trial_train, trial_test = model_lab.split_rows(data, 25)
    shared = set(baseline_test) & set(trial_test)
    groups = set(data.iloc[sorted(shared)]["group"])
    assert groups.isdisjoint(data.iloc[baseline_train]["group"])
    assert groups.isdisjoint(data.iloc[trial_train]["group"])

    response = client.post("/api/model-lab/run", params={"test_percent": 25, "n_estimators": 30})
    assert response.status_code == 200
    run = response.json()
    assert run["shared_test_rows"] == len(shared) > 1
    assert run["baseline"]["settings"] == config["original"]
    assert run["trial"]["settings"]["n_estimators"] == 30
    assert run["trial"]["train_rows"] < run["baseline"]["train_rows"]
    assert run["trial"]["metrics"]["mae"] > 0
    assert [point["recorded"] for point in run["predictions"]] == data.iloc[sorted(shared)]["Fare"].tolist()
    for key in ("baseline", "trial"):
        point_errors = [abs(point[key] - point["recorded"]) for point in run["predictions"]]
        assert sum(point_errors) / len(shared) == pytest.approx(run[key]["metrics"]["mae"])
    assert research.model().named_steps["regressor"].n_estimators == config["original"]["n_estimators"]


def test_downloadable_csv_trains_and_default_settings_match():
    sample = client.get("/api/model-lab/sample.csv")
    assert sample.status_code == 200 and sample.headers["content-type"].startswith("text/csv")
    expected_rows = len(sample.text.strip().splitlines()) - 1
    result = client.post("/api/model-lab/run?dataset=upload", content=sample.content,
                         headers={"Content-Type": "text/csv"})
    assert result.status_code == 200
    run = result.json()
    assert run["rows"] == expected_rows
    assert run["baseline"] == run["trial"]
    assert all(point["baseline"] == point["trial"] for point in run["predictions"])


def test_upload_and_parameter_validation():
    bad = client.post("/api/model-lab/run?dataset=upload", content=b"Class,Fare\nEconomy,4000",
                      headers={"Content-Type": "text/csv"})
    assert bad.status_code == 422
    assert "Missing CSV columns" in bad.json()["detail"]
    oversized = client.post("/api/model-lab/run?dataset=upload", content=b"x" * (48 * 1024 + 1),
                            headers={"Content-Type": "text/csv"})
    assert oversized.status_code == 413
    assert client.post("/api/model-lab/run?max_depth=200").status_code == 422
