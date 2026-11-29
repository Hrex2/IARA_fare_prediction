import json
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest
from fastapi.testclient import TestClient

from backend import observations as history
from backend import watches as w
from backend.main import app

client = TestClient(app)
START = "2026-11-28T08:00:00+05:30"
NINE = "2026-11-28T09:00:00+05:30"
TEN = "2026-11-28T10:00:00+05:30"
DUE = "2026-12-01T18:00:00+05:30"


@pytest.fixture(autouse=True)
def database(tmp_path, monkeypatch):
    monkeypatch.setenv("IARA_OBSERVATIONS_DB", str(tmp_path / "local.sqlite3"))
    monkeypatch.setenv("IARA_WATCH_NOW", START)
    history.migrate()


def create(kind="target", **fields):
    if kind == "target":
        fields.setdefault("target_minor", 450000)
    response = client.post("/api/watches", json={"kind":kind, "deadline":DUE, **fields})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def records(table):
    with closing(history.connect()) as db:
        return [dict(row) for row in db.execute("SELECT * FROM " + table)]


def notifications():
    return [json.loads(row["payload"]) for row in records("local_notification")]


def test_target_once_despite_overlap_and_restart():
    wid = create()
    history.ingest("initial")
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(w.poll, [w.instant(NINE)]*4))
    history.ingest("hour-later")
    history.migrate()
    w.poll(w.instant(DUE))
    event, = notifications()
    assert event["watch_id"] == wid and event["quote"]["amount_minor"] == 450000
    assert event["quote"]["observed_at"] == w.instant(NINE).isoformat()
    assert client.get("/api/watches").json()[0]["state"] == "matched"


def test_baseline_and_strict_drop(monkeypatch):
    history.ingest("initial")
    monkeypatch.setenv("IARA_WATCH_NOW", NINE)
    create("drop")
    history.ingest("hour-later")
    w.poll(w.instant(TEN))
    assert not notifications()
    history.ingest("drop")
    w.poll(w.instant("2026-11-28T16:00:00+05:30"))
    event, = notifications()
    assert event["baseline"]["amount_minor"] == 450000
    assert event["quote"]["amount_minor"] == 449900


def test_outage_missed_target_and_late_creation(monkeypatch):
    a = create(target_minor=400000)
    for case in ("initial","hour-later","failure"):
        history.ingest(case)
    monkeypatch.setenv("IARA_WATCH_NOW","2026-11-28T11:00:00+05:30")
    b = create()
    w.poll(w.instant("2026-12-01T17:59:59+05:30"))
    assert not notifications()
    w.poll(w.instant(DUE))
    events = notifications()
    assert {e["watch_id"] for e in events} == {a,b}
    assert all(e["type"]=="book_by_reminder" and e["last_success_at"]==w.instant(TEN).isoformat()
               and e["deadline"]=="2026-12-01T12:30:00+00:00" for e in events)


def test_date_only_cancel_and_expiry():
    wid = create("reminder")
    cancelled = create("reminder")
    assert client.delete(f"/api/watches/{cancelled}").json()["state"] == "cancelled"
    w.poll(w.instant(DUE))
    w.poll(w.instant(DUE))
    event, = notifications()
    assert event["watch_id"] == wid and event["last_success_at"] is None
    expired = create(deadline="2026-12-04T12:00:00+05:30")
    w.poll(w.instant("2026-12-04T08:00:00+05:30"))
    assert len(notifications()) == 1
    assert client.get("/api/watches").json()[-1]["id"] == expired
    assert client.get("/api/watches").json()[-1]["state"] == "expired"


def test_flexible_pending_baseline_and_actual_match():
    create("drop",first_date="2026-12-04",last_date="2026-12-05")
    assert client.get("/api/watches").json()[0]["state"] == "pending_baseline"
    history.ingest("initial")
    history.ingest("alternate")
    w.poll(w.instant("2026-11-28T17:00:00+05:30"))
    event, = notifications()
    assert (event["baseline"]["flight"],event["baseline"]["departure_date"]) == ("AI805","2026-12-04")
    assert (event["quote"]["flight"],event["quote"]["departure_date"]) == ("AI807","2026-12-05")


def test_basis_and_partition_isolation():
    create()
    history.ingest("wrong-basis")
    history.ingest("initial")
    with closing(history.connect()) as db, db:
        db.execute("UPDATE fare_observation SET is_fixture=0")
    w.poll(w.instant(DUE))
    event, = notifications()
    assert event["type"]=="book_by_reminder" and event["last_success_at"] is None


def test_deadline_quote_wins_and_delivery_retries():
    wid = create(deadline=NINE)
    history.ingest("initial")

    def broken(db, event, now):
        w.local_sink(db,event,now)
        raise RuntimeError("simulated local delivery failure")

    with pytest.raises(RuntimeError):
        w.poll(w.instant(NINE),broken)
    assert records("watch_event")[0]["delivered_at"] is None and not notifications()
    w.poll(w.instant(TEN))
    w.poll(w.instant(TEN))
    event, = notifications()
    assert event["watch_id"] == wid and event["type"] == "price_alert"


def test_delivery_after_process_restart():
    import subprocess
    import sys

    create(deadline=NINE)
    history.ingest("initial")

    def offline(db, event, now):
        raise OSError("sink offline")

    with pytest.raises(OSError):
        w.poll(w.instant(NINE), offline)
    for _ in range(2):
        subprocess.run([sys.executable, "-m", "backend.watches", "--at", TEN],
                       capture_output=True, check=True)
    assert len(records("watch_event")) == len(notifications()) == 1


def test_cancel_pending_delivery_and_ignore_after_deadline():
    wid = create(deadline=NINE)
    history.ingest("hour-later")

    def offline(db, event, now):
        raise OSError("sink offline")

    with pytest.raises(OSError):
        w.poll(w.instant(TEN), offline)
    event = json.loads(records("watch_event")[0]["payload"])
    assert event["type"] == "book_by_reminder"
    assert event["price_check"] == "Price could not be checked"
    client.delete(f"/api/watches/{wid}")
    w.poll(w.instant(TEN))
    assert not notifications()
