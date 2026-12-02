"""Local fixture history. Run python -m backend.observations --help."""
import argparse
import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException

from . import fixture_provider as fixture
from .quotes import validate_quote

router = APIRouter()


def db_path():
    return Path(os.getenv("IARA_OBSERVATIONS_DB", "var/observations.sqlite3"))


def connect():
    db = sqlite3.connect(db_path())
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def migrate():
    db_path().parent.mkdir(parents=True, exist_ok=True)
    with closing(connect()) as db:
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version > 2:
            raise ValueError("Unsupported observation schema version")
        if version == 0:
            sql = Path(__file__).with_name("migrations") / "001_observations.sql"
            db.executescript(sql.read_text(encoding="utf-8-sig"))
        if version < 2:
            sql = Path(__file__).with_name("migrations") / "002_watches.sql"
            db.executescript(sql.read_text(encoding="utf-8-sig"))


def utc(value):
    stamp = datetime.fromisoformat(value)
    if stamp.utcoffset() is None:
        raise ValueError("Expected a timezone-aware timestamp")
    return stamp.astimezone(timezone.utc).isoformat(timespec="seconds")


def ingest(case):
    criteria_spec, search_id = fixture.search(case)
    checked_at, quote = fixture.check(case)
    checked_at = utc(checked_at)
    validated = validate_quote(quote, criteria_spec, fixture.SOURCE) if quote else None
    status, reason = "failed", "Fixture provider unavailable"
    key = (search_id, 1, fixture.SOURCE)
    with closing(connect()) as db, db:
        criteria = json.dumps(criteria_spec, sort_keys=True)
        db.execute("INSERT INTO observation_search VALUES (?, ?) ON CONFLICT DO NOTHING",
                   (search_id, criteria))
        stored = db.execute("SELECT criteria FROM observation_search WHERE search_id=?",
                            (search_id,)).fetchone()[0]
        if stored != criteria:
            raise ValueError("Search identifier already has different comparable criteria")
        if validated:
            minor = Decimal(str(validated["fare"])) * 100
            if minor != minor.to_integral_value():
                raise ValueError("INR amount requires whole paise")
            db.execute("""INSERT INTO fare_observation VALUES (?,?,?,?,?,?)
                          ON CONFLICT DO NOTHING""",
                       (*key, utc(validated["observedAt"]), checked_at, int(minor)))
            status, reason = "success", None
        elif quote is not None:
            status, reason = "rejected", "Quote failed comparability validation"
        db.execute("""INSERT INTO observation_attempt VALUES (?,?,?,?,?,?)
                      ON CONFLICT DO NOTHING""", (*key, checked_at, status, reason))


@router.get("/api/observations/latest")
def latest(search_id: str, dataset: Literal["fixture", "production"] = "production"):
    if not db_path().is_file():
        raise HTTPException(503, "Run python -m backend.observations migrate first")
    is_fixture = dataset == "fixture"
    key = (search_id, int(is_fixture))
    with closing(connect()) as db, db:
        db.execute("BEGIN")
        if db.execute("PRAGMA user_version").fetchone()[0] not in (1, 2):
            raise HTTPException(503, "Observation schema version 1 required")
        observation = db.execute("""SELECT criteria, source, observed_at, retrieved_at, amount_minor
            FROM fare_observation JOIN observation_search USING(search_id)
            WHERE search_id=? AND is_fixture=? ORDER BY observed_at DESC, source LIMIT 1""", key).fetchone()
        attempt = db.execute("""SELECT checked_at, status, reason, source FROM observation_attempt
            WHERE search_id=? AND is_fixture=? ORDER BY checked_at DESC, source LIMIT 1""", key).fetchone()
    result = None
    if observation:
        result = dict(json.loads(observation["criteria"]), source=observation["source"],
                      observed_at=observation["observed_at"], retrieved_at=observation["retrieved_at"],
                      amount=observation["amount_minor"] / 100)
    return {"search_id": search_id, "is_fixture": is_fixture,
            "status": "available" if result else "unavailable", "observation": result,
            "latest_attempt": dict(attempt) if attempt else None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("migrate")
    ingest_command = commands.add_parser("ingest")
    ingest_command.add_argument("case", choices=(*fixture.CASES, *fixture.WATCH_CASES, "all"))
    args = parser.parse_args()
    if args.command == "migrate":
        migrate()
    else:
        for case in fixture.CASES if args.case == "all" else (args.case,):
            ingest(case)
        print(json.dumps(latest(fixture.search(case)[1], "fixture"), indent=2))


if __name__ == "__main__":
    main()
