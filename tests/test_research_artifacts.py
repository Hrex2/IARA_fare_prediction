from __future__ import annotations

import hashlib
import json
import pickle
import sys
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import pandas as pd
from fastapi.testclient import TestClient

from backend import research
from backend.main import app

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / "artifacts" / "public"
client = TestClient(app)


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def test_artifact_catalog_download_headers_and_checksums():
    catalog = client.get("/api/research/artifacts")
    assert catalog.status_code == 200
    body = catalog.json()
    assert body["features"] == research.FEATURES
    assert [item["key"] for item in body["artifacts"]] == ["model", "dataset", "notebook", "bundle"]
    for item in body["artifacts"]:
        path = ARTIFACTS / item["filename"]
        assert path.is_file()
        response = client.get(f"/api/research/artifacts/{item['key']}")
        assert response.status_code == 200
        assert response.headers["content-disposition"].endswith(f'filename="{item["filename"]}"')
        assert response.headers["content-type"].startswith(item["mediaType"].split(";")[0])
        assert response.headers["x-content-sha256"] == item["sha256"] == digest(response.content)
        assert len(response.content) == item["sizeBytes"]


def test_artifact_routes_are_allowlisted_and_missing_files_fail_closed(monkeypatch, tmp_path):
    assert client.get("/api/research/artifacts/../../backend/research.py").status_code == 404
    from backend import artifacts
    monkeypatch.setattr(artifacts, "ARTIFACT_DIR", tmp_path)
    missing = client.get("/api/research/artifacts/model")
    assert missing.status_code == 503
    assert "temporarily unavailable" in missing.json()["detail"]


def test_zip_contains_only_approved_resources_and_valid_checksum_list():
    with ZipFile(ARTIFACTS / "IARA_Research_Artifacts.zip") as package:
        names = set(package.namelist())
        assert names == {
            "model/IARA_Stage3_L7_Random_Forest.pkl",
            "dataset/IARA_L7_heldout_interpolation.csv",
            "notebook/IARA_Fare_Prediction_Reproducibility.ipynb",
            "README.md", "checksums.txt",
        }
        checksums = package.read("checksums.txt").decode().splitlines()
        for line in checksums:
            expected, name = line.split("  ", 1)
            assert digest(package.read(name)) == expected
        assert b"training dataset" in package.read("README.md").lower()


def test_dataset_schema_is_heldout_only_and_contains_no_private_fields():
    path = ARTIFACTS / "IARA_L7_heldout_interpolation.csv"
    data = pd.read_csv(path, keep_default_na=False, float_precision="round_trip")
    assert len(data) == 35_227
    assert set(data["partition"]) == {"interpolation"}
    assert set(data["level"]) == {"L7"}
    assert data["Days_left"].between(1, 40).all()
    assert data.columns.tolist() == [
        "row_id", "group", "Date_of_journey", "Flight_code", "Class", "Source", "Destination", "Days_left",
        "Journey_day", "Duration_in_hours", "Airline", "actual_fare", "predicted_fare", "absolute_error",
        "relative_error", "support_count", "lead_outside_range", "duration_outside_range", "level", "partition", "fold", "fit_rows",
    ]
    lowered = " ".join(data.columns).lower()
    assert not any(token in lowered for token in ("email", "phone", "password", "secret", "token", "api_key"))


def test_downloaded_pickle_loads_and_matches_saved_pipeline():
    with (ARTIFACTS / "IARA_Stage3_L7_Random_Forest.pkl").open("rb") as stream:
        exported = pickle.load(stream)
    rows = research.records("interpolation").loc[:50]
    expected = research.predict(rows)
    actual = exported.predict(rows.loc[:, research.FEATURES])
    assert (expected == actual).all()


def test_notebook_json_and_executable_cells(tmp_path, monkeypatch):
    import numpy as np
    import sklearn

    assert sklearn.__version__ == "1.6.1"
    notebook = json.loads((ARTIFACTS / "IARA_Fare_Prediction_Reproducibility.ipynb").read_text(encoding="utf-8"))
    assert notebook["nbformat"] == 4
    assert all(cell.get("outputs", []) == [] for cell in notebook["cells"] if cell["cell_type"] == "code")
    namespace = {"__name__": "__main__", "__file__": str(tmp_path / "notebook.py")}
    model_path = str(ARTIFACTS / "IARA_Stage3_L7_Random_Forest.pkl")
    csv_path = str(ARTIFACTS / "IARA_L7_heldout_interpolation.csv")
    namespace.update(model_path=model_path, csv_path=csv_path)
    for cell in notebook["cells"]:
        if cell["cell_type"] != "code":
            continue
        source = "".join(cell["source"])
        if "from google.colab import files" in source or source.startswith("%pip "):
            continue
        exec(compile(source, "IARA_Fare_Prediction_Reproducibility.ipynb", "exec"), namespace)
    assert np.isclose(namespace["prediction"], namespace["pipeline"].predict(namespace["model_input"])[0], rtol=0, atol=0)
    assert "score" in namespace



