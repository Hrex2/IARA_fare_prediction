from contextlib import closing

from fastapi.testclient import TestClient

from backend import observations
from backend.main import app

client = TestClient(app)


def test_public_mode_signal_is_additive_and_marks_personal_watches_unavailable(monkeypatch):
    from backend import main
    from backend.config import AppSettings

    monkeypatch.setattr(main, "settings", AppSettings.from_env({"IARA_PUBLIC_DEMO": "true"}))
    response = client.get("/api/public-mode")
    assert response.status_code == 200
    assert response.json() == {"publicDemo": True, "personalWatchesAvailable": False}


def test_public_mode_preserves_watch_data_but_denies_all_watch_routes(tmp_path, monkeypatch):
    monkeypatch.setenv("IARA_OBSERVATIONS_DB", str(tmp_path / "public.sqlite3"))
    monkeypatch.setenv("IARA_WATCH_NOW", "2026-11-28T08:00:00+05:30")
    monkeypatch.delenv("IARA_PUBLIC_DEMO", raising=False)
    observations.migrate()
    created = client.post("/api/watches", json={
        "kind": "reminder", "deadline": "2026-12-01T18:00:00+05:30"
    })
    assert created.status_code == 201
    watch_id = created.json()["id"]

    monkeypatch.setenv("IARA_PUBLIC_DEMO", "true")
    disabled = "Personal fare watches are unavailable in the public demo."
    requests = [
        client.get("/api/watches"),
        client.get("/api/watches/deliveries"),
        client.post("/api/watches", json={"kind": "reminder", "deadline": "2026-12-01T18:00:00+05:30"}),
        client.delete(f"/api/watches/{watch_id}"),
    ]
    assert all(response.status_code == 503 for response in requests)
    assert all(response.json() == {"detail": disabled} for response in requests)

    with closing(observations.connect()) as db:
        row = db.execute("SELECT id,state FROM fare_watch").fetchone()
        assert tuple(row) == (watch_id, "active")
        assert db.execute("SELECT count(*) FROM fare_watch").fetchone()[0] == 1


def test_development_mode_keeps_local_fixture_watch_workflow(tmp_path, monkeypatch):
    monkeypatch.setenv("IARA_OBSERVATIONS_DB", str(tmp_path / "development.sqlite3"))
    monkeypatch.setenv("IARA_WATCH_NOW", "2026-11-28T08:00:00+05:30")
    monkeypatch.delenv("IARA_PUBLIC_DEMO", raising=False)
    observations.migrate()
    response = client.post("/api/watches", json={
        "kind": "reminder", "deadline": "2026-12-01T18:00:00+05:30"
    })
    assert response.status_code == 201
    assert client.get("/api/watches").json()[0]["id"] == response.json()["id"]
