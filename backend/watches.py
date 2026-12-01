"""Local, one-shot watches over the Phase 1 synthetic observation partition."""
import argparse
import json
import os
from contextlib import closing, contextmanager
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, Field

from . import fixture_provider as fixture
from .config import AppSettings
from .observations import connect


def require_private_watch_mode():
    """Reject shared fixture watches when the app is configured for public access."""
    if AppSettings.from_env().public_demo:
        raise HTTPException(503, "Personal fare watches are unavailable in the public demo.")


router = APIRouter(prefix="/api/watches", dependencies=[Depends(require_private_watch_mode)])
OWNER = "local-test-user"
FILTERS = ("origin", "destination", "cabin", "currency", "fare_basis")


def instant(value):
    stamp = datetime.fromisoformat(value)
    if stamp.utcoffset() is None:
        raise ValueError("Clock timestamps must include an offset")
    return stamp.astimezone(timezone.utc)


def clock():
    value = os.getenv("IARA_WATCH_NOW")
    return instant(value) if value else datetime.now(timezone.utc)


@contextmanager
def transaction():
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        yield db


class WatchRequest(BaseModel):
    kind: Literal["target", "drop", "reminder"]
    search_id: str = fixture.SEARCH_ID
    first_date: date | None = None
    last_date: date | None = None
    target_minor: int | None = Field(default=None, gt=0, strict=True)
    deadline: AwareDatetime
    timezone: str = "Asia/Kolkata"


def observations(db, watch, cutoff, now):
    """Only validated fixture successes known by cutoff for still-eligible flights."""
    criteria = json.loads(watch["criteria"])
    rows = db.execute("""SELECT o.*, s.criteria FROM fare_observation o
        JOIN observation_search s USING(search_id)
        WHERE is_fixture=1 AND source=? AND (? IS NULL OR o.search_id=?)
          AND observed_at<=? AND retrieved_at<=?
        ORDER BY observed_at, amount_minor, search_id""",
        (fixture.SOURCE, watch["fixed_search_id"], watch["fixed_search_id"],
         cutoff.isoformat(timespec="microseconds"), cutoff.isoformat(timespec="microseconds")))
    for row in rows:
        trip = json.loads(row["criteria"])
        if (any(trip[k] != criteria[k] for k in FILTERS)
                or not watch["first_date"] <= trip["date"] <= watch["last_date"]):
            continue
        departs = trip["itinerary"][0]["departs_at"]
        if instant(departs) <= now:
            continue
        yield {"search_id": row["search_id"], "flight": trip["flight"], "departure_date": trip["date"],
               "departs_at": departs, "observed_at": row["observed_at"], "amount_minor": row["amount_minor"]}


@router.post("", status_code=201)
def create_watch(body: WatchRequest, now: datetime = Depends(clock)):
    try:
        ZoneInfo(body.timezone)
    except (ValueError, ZoneInfoNotFoundError) as exc:
        raise HTTPException(422, "Unknown traveler timezone") from exc
    if (body.kind == "target") != (body.target_minor is not None):
        raise HTTPException(422, "Supply target_minor exactly for target watches")
    if (body.first_date is None) != (body.last_date is None):
        raise HTTPException(422, "Supply both departure-range dates")
    with transaction() as db:
        stored = db.execute("SELECT criteria FROM observation_search WHERE search_id=?", (body.search_id,)).fetchone()
        if stored:
            criteria = json.loads(stored[0])
        else:
            known = dict((key, trip) for trip, key in (fixture.search("initial"), fixture.search("alternate")))
            if body.search_id not in known:
                raise HTTPException(404, "Unknown reference itinerary")
            criteria = known[body.search_id]
            db.execute("INSERT INTO observation_search VALUES (?,?)", (body.search_id, json.dumps(criteria, sort_keys=True)))
        first = body.first_date or date.fromisoformat(criteria["date"])
        last = body.last_date or first
        fixed = body.search_id if body.first_date is None else None
        expiry = instant(criteria["itinerary"][0]["departs_at"]) if fixed else datetime.combine(
            last + timedelta(days=1), time.min, ZoneInfo("Asia/Kolkata")).astimezone(timezone.utc)
        deadline = body.deadline.astimezone(timezone.utc)
        if first > last or now >= min(deadline, expiry):
            raise HTTPException(422, "Choose an ordered travel range and future deadline and expiry")
        state = "pending_baseline" if body.kind == "drop" else "active"
        wid = db.execute("""INSERT INTO fare_watch(owner,kind,fixed_search_id,criteria,first_date,last_date,
            target_minor,created_at,deadline,timezone,expires_at,state) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
            (OWNER, body.kind, fixed, json.dumps(criteria), first.isoformat(), last.isoformat(),
             body.target_minor, now.isoformat(), deadline.isoformat(), body.timezone, expiry.isoformat(), state)).lastrowid
        watch = db.execute("SELECT * FROM fare_watch WHERE id=?", (wid,)).fetchone()
        if body.kind == "drop":
            latest = {q["search_id"]: q for q in observations(db, watch, now, now)}
            if latest:
                baseline = min(latest.values(), key=lambda q: (q["amount_minor"], q["search_id"]))
                db.execute("UPDATE fare_watch SET baseline=?,state='active' WHERE id=?", (json.dumps(baseline), wid))
        return watch_info(db.execute("SELECT * FROM fare_watch WHERE id=?", (wid,)).fetchone())


def watch_info(row):
    data = dict(row)
    data.update(criteria=json.loads(data["criteria"]), baseline=json.loads(data["baseline"]) if data["baseline"] else None,
                is_fixture=True)
    return data


@router.get("")
def list_watches():
    with closing(connect()) as db:
        return [watch_info(row) for row in db.execute("SELECT * FROM fare_watch WHERE owner=? ORDER BY id", (OWNER,))]


@router.get("/deliveries")
def deliveries():
    with closing(connect()) as db:
        rows = db.execute("""SELECT n.payload FROM local_notification n JOIN fare_watch w
                             ON w.id=n.watch_id WHERE w.owner=? ORDER BY w.id""", (OWNER,))
        return [json.loads(row["payload"]) for row in rows]


@router.delete("/{watch_id}")
def cancel(watch_id: int):
    with transaction() as db:
        watch = db.execute("SELECT state FROM fare_watch WHERE id=? AND owner=?", (watch_id, OWNER)).fetchone()
        if not watch:
            raise HTTPException(404, "Unknown watch")
        if not db.execute("SELECT 1 FROM local_notification WHERE watch_id=?", (watch_id,)).fetchone():
            db.execute("UPDATE fare_watch SET state='cancelled' WHERE id=? AND state!='expired'", (watch_id,))
        return {"state": db.execute("SELECT state FROM fare_watch WHERE id=?", (watch_id,)).fetchone()[0]}


def evaluate(db, watch, now):
    wid = watch["id"]
    if now >= instant(watch["expires_at"]):
        db.execute("UPDATE fare_watch SET state='expired' WHERE id=?", (wid,))
        return
    deadline = instant(watch["deadline"])
    created = instant(watch["created_at"])
    if now < created:
        return
    baseline = json.loads(watch["baseline"]) if watch["baseline"] else None
    match = last = None
    for quote in observations(db, watch, min(now, deadline), now):
        last = quote
        stamp = instant(quote["observed_at"])
        if stamp < created:
            continue
        if watch["kind"] == "target" and quote["amount_minor"] <= watch["target_minor"]:
            match = quote
        if watch["kind"] == "drop":
            if baseline is None:
                baseline = quote
                db.execute("UPDATE fare_watch SET state='active',baseline=? WHERE id=?", (json.dumps(quote), wid))
            elif stamp > instant(baseline["observed_at"]) and quote["amount_minor"] < baseline["amount_minor"]:
                match = quote
        if match:
            break
    if not match and now < deadline:
        return
    payload = {"watch_id": wid, "owner": OWNER, "is_fixture": True, "currency": "INR",
               "type": "price_alert" if match else "book_by_reminder", "deadline": watch["deadline"],
               "timezone": watch["timezone"], "quote": match, "baseline": baseline,
               "last_success_at": last["observed_at"] if last else None}
    if not match:
        payload["price_check"] = ("Last successful comparable observation at " + last["observed_at"]
                                  if last else "Price could not be checked")
    db.execute("INSERT INTO watch_event(watch_id,payload) VALUES (?,?)", (wid,json.dumps(payload)))
    db.execute("UPDATE fare_watch SET state=? WHERE id=?", ("matched" if match else "reminded",wid))


def local_sink(db, event, now):
    db.execute("INSERT INTO local_notification VALUES (?,?,?) ON CONFLICT(watch_id) DO NOTHING",
               (event["watch_id"], event["payload"], now.isoformat()))


def poll(now, sink=local_sink):
    with transaction() as db:
        for watch in db.execute("SELECT * FROM fare_watch WHERE state IN ('active','pending_baseline')").fetchall():
            evaluate(db, watch, now)
    with transaction() as db:
        events = db.execute("""SELECT e.*,w.expires_at FROM watch_event e JOIN fare_watch w ON w.id=e.watch_id
            WHERE delivered_at IS NULL AND state IN ('matched','reminded') ORDER BY watch_id""").fetchall()
        for event in events:
            quote = json.loads(event["payload"])["quote"]
            if now >= instant(event["expires_at"]) or (quote and now >= instant(quote["departs_at"])):
                db.execute("UPDATE fare_watch SET state='expired' WHERE id=?", (event["watch_id"],))
                continue
            sink(db, event, now)
            db.execute("UPDATE watch_event SET delivered_at=? WHERE watch_id=?", (now.isoformat(),event["watch_id"]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--at", help="Run one polling cycle at this offset-aware fake time")
    args = parser.parse_args()
    poll(instant(args.at) if args.at else clock())
    with closing(connect()) as db:
        print(json.dumps([json.loads(row[0]) for row in db.execute(
            "SELECT payload FROM local_notification ORDER BY watch_id")], indent=2))
