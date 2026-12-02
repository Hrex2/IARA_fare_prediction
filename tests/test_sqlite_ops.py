from datetime import datetime, timezone
import json
import sqlite3

import pytest

from backend import observations
from backend.sqlite_ops import backup, main, restore_candidate, validate
from backend.watches import WatchRequest, create_watch, poll


def test_backup_and_restore_keep_observations_watches_and_sink(monkeypatch, tmp_path, capsys):
    source = tmp_path / "live.sqlite3"
    monkeypatch.setenv("IARA_OBSERVATIONS_DB", str(source))
    observations.migrate()
    observations.ingest("initial")

    create_watch(WatchRequest(
        kind="target", search_id="dec04-del-bom", target_minor=450000,
        deadline="2026-12-01T18:00:00+05:30", timezone="Asia/Kolkata",
    ), now=datetime.fromisoformat("2026-11-28T08:00:00+05:30"))
    poll(datetime.fromisoformat("2026-11-28T09:00:00+05:30").astimezone(timezone.utc))

    backup_path = tmp_path / "backups" / "iara-before-deploy.sqlite3"
    main(["backup", "--source", str(source), "--destination", str(backup_path)])
    assert json.loads(capsys.readouterr().out)["counts"]["local_notification"] == 1
    assert validate(backup_path)["counts"]["fare_observation"] == 1

    restored_path = tmp_path / "restore-candidate.sqlite3"
    result = restore_candidate(backup_path, restored_path)
    assert result["counts"]["fare_watch"] == 1
    assert result["counts"]["watch_event"] == result["counts"]["local_notification"] == 1
    with sqlite3.connect(restored_path) as db:
        assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        payload = json.loads(db.execute("SELECT payload FROM local_notification").fetchone()[0])
    assert payload["type"] == "price_alert"


def test_backup_and_restore_refuse_to_overwrite_existing_files(tmp_path):
    source = tmp_path / "schema.sqlite3"
    from backend.observations import migrate

    import os
    old_path = os.environ.get("IARA_OBSERVATIONS_DB")
    os.environ["IARA_OBSERVATIONS_DB"] = str(source)
    try:
        migrate()
    finally:
        if old_path is None:
            os.environ.pop("IARA_OBSERVATIONS_DB", None)
        else:
            os.environ["IARA_OBSERVATIONS_DB"] = old_path

    protected = tmp_path / "keep.sqlite3"
    protected.write_bytes(b"existing operator data")
    with pytest.raises(FileExistsError):
        backup(source, protected)
    assert protected.read_bytes() == b"existing operator data"


def test_online_backup_is_consistent_during_uncommitted_write(monkeypatch, tmp_path):
    source = tmp_path / "live-write.sqlite3"
    monkeypatch.setenv("IARA_OBSERVATIONS_DB", str(source))
    observations.migrate()
    writer = sqlite3.connect(source, timeout=30)
    try:
        writer.execute("BEGIN IMMEDIATE")
        writer.execute("INSERT INTO observation_search VALUES (?, ?)",
                       ("not-committed-yet", "{}"))
        backup_path = tmp_path / "consistent.sqlite3"
        backup(source, backup_path)
        assert validate(backup_path)["counts"]["observation_search"] == 0
        writer.commit()
    finally:
        writer.close()
    assert validate(source)["counts"]["observation_search"] == 1


def test_validation_rejects_corrupt_database(tmp_path):
    corrupt = tmp_path / "corrupt.sqlite3"
    corrupt.write_bytes(b"not a database")
    with pytest.raises(sqlite3.DatabaseError):
        validate(corrupt)
