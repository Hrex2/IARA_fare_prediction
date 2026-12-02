import os
import sqlite3
import subprocess
import sys

import pytest
from fastapi.testclient import TestClient

from backend import fixture_provider as fixture
from backend import observations
from backend.main import app


@pytest.fixture
def database(tmp_path, monkeypatch):
    path = tmp_path / "history.sqlite3"
    monkeypatch.setenv("IARA_OBSERVATIONS_DB", str(path))
    observations.migrate()
    return path


def read(dataset="fixture", search_id=fixture.SEARCH_ID):
    response = TestClient(app).get("/api/observations/latest",
                                   params={"dataset": dataset, "search_id": search_id})
    assert response.status_code == 200
    return response.json()


def test_migration_creates_missing_ephemeral_database_parent(tmp_path, monkeypatch):
    path = tmp_path / "tmp" / "iara" / "observations.sqlite3"
    monkeypatch.setenv("IARA_OBSERVATIONS_DB", str(path))
    assert not path.parent.exists()

    observations.migrate()

    assert path.is_file()
    with sqlite3.connect(path) as db:
        assert db.execute("PRAGMA user_version").fetchone()[0] == 2


def test_timeline_and_restart(database):
    def command(*args):
        subprocess.run([sys.executable, "-m", "backend.observations", *args],
                       env=os.environ.copy(), check=True, capture_output=True)

    command("ingest", "initial")
    record = read()["observation"]
    assert record["amount"] == 4500 and record["currency"] == "INR"
    assert record["itinerary"] == fixture.CRITERIA["itinerary"]
    assert record["fare_basis"] == fixture.CRITERIA["fare_basis"]
    assert record["source"] == fixture.SOURCE and read()["is_fixture"]
    assert record["observed_at"] == "2026-11-28T03:30:00+00:00"
    command("ingest", "initial")
    command("ingest", "all")
    command("migrate")
    command("ingest", "all")
    with sqlite3.connect(database) as db:
        assert db.execute("SELECT count(*) FROM fare_observation").fetchone()[0] == 2
        assert db.execute("SELECT count(*) FROM observation_attempt").fetchone()[0] == 7
    result = read()
    assert result["observation"]["observed_at"] == "2026-11-28T04:30:00+00:00"
    assert result["latest_attempt"]["checked_at"] == "2026-11-28T09:30:00+00:00"
    assert result["latest_attempt"]["status"] == "failed"
    assert read("production")["observation"] is None
    assert read(search_id="unknown")["status"] == "unavailable"


@pytest.mark.parametrize("case", ["wrong-itinerary", "wrong-cabin", "wrong-currency", "wrong-basis"])
def test_mismatch_never_becomes_latest(database, case):
    observations.ingest(case)
    result = read()
    assert result["status"] == "unavailable" and result["observation"] is None
    assert result["latest_attempt"]["status"] == "rejected"
    observations.ingest("initial")
    assert read()["observation"]["observed_at"] == "2026-11-28T03:30:00+00:00"
    assert read()["latest_attempt"]["status"] == "rejected"
