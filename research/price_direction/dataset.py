"""Phase 1 success records and the frozen INR direction-label builder."""
import hashlib
import json
import sqlite3
from bisect import bisect_left
from collections import defaultdict
from contextlib import closing
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from backend.fixture_provider import SOURCE as FIXTURE_SOURCE

TRAIN_END = datetime(2026, 11, 20, tzinfo=timezone.utc)
TEST_END = datetime(2026, 12, 10, tzinfo=timezone.utc)
WINDOW = timedelta(hours=6)
HORIZONS = (3, 5)
CLASSES = ("flat", "fall", "rise")


def instant(value):
    result = datetime.fromisoformat(value)
    if result.utcoffset() is None:
        raise ValueError("Expected a timezone-aware timestamp")
    return result.astimezone(timezone.utc)


def direction(anchor, outcome):
    change = outcome - anchor
    if abs(change) * 100 <= max(1000000, 2 * anchor):
        return "flat"
    return "rise" if change > 0 else "fall"


@dataclass(frozen=True)
class Quote:
    id: str
    group: str
    route: str
    departure: datetime
    observed: datetime
    retrieved: datetime
    amount: int
    fixture: bool
    source: str


def quote(search_id, fixture, source, criteria, observed, retrieved, amount):
    for key in ("origin", "destination", "date", "flight", "cabin", "fare_basis", "itinerary"):
        if not criteria.get(key):
            raise ValueError(f"Incomplete observation criteria: {key}")
    required_leg = ("origin", "destination", "marketing_flight", "operating_flight",
                    "departs_at", "arrives_at")
    for leg in criteria["itinerary"]:
        if not isinstance(leg, dict) or not all(leg.get(field) for field in required_leg):
            raise ValueError("Incomplete itinerary leg")
        if instant(leg["arrives_at"]) <= instant(leg["departs_at"]):
            raise ValueError("Invalid leg duration")
    if criteria["currency"] != "INR" or type(amount) is not int or amount <= 0:
        raise ValueError("Expected a positive INR amount in paise")
    seen, received = instant(observed), instant(retrieved)
    if received < seen:
        raise ValueError("Retrieval precedes observation")
    identity = json.dumps([search_id, int(fixture), source, observed], separators=(",", ":"))
    group = json.dumps([fixture, source, criteria], sort_keys=True, separators=(",", ":"))
    return Quote(identity, group, criteria["origin"]+"-"+criteria["destination"],
                 instant(criteria["itinerary"][0]["departs_at"]), seen, received, amount, fixture, source)


def load_db(path):
    # Inspect the success table only; mode=ro cannot create a missing database.
    with closing(sqlite3.connect(Path(path).resolve().as_uri()+"?mode=ro", uri=True)) as db:
        rows = db.execute("""SELECT search_id,is_fixture,source,criteria,observed_at,retrieved_at,amount_minor
            FROM fare_observation JOIN observation_search USING(search_id) ORDER BY observed_at,search_id""")
        return [quote(sid, bool(f), src, json.loads(c), obs, ret, amount)
                for sid,f,src,c,obs,ret,amount in rows if json.loads(c)["currency"] == "INR"]


def approved_sources(path, manifest):
    if manifest is None:
        return set()
    policy = json.loads(Path(manifest).read_text(encoding="utf-8"))
    if Path(str(path)+"-wal").exists():
        raise ValueError("Use a closed, standalone database snapshot for permission verification")
    digest = hashlib.sha256(Path(path).read_bytes()).hexdigest()
    if policy["sha256"] != digest or not policy.get("research_use_evidence"):
        raise ValueError("Permission evidence or matching snapshot digest missing")
    sources = policy["approved_sources"]
    if not isinstance(sources, list) or not all(isinstance(s,str) and s for s in sources):
        raise ValueError("Invalid approved sources")
    return set(sources) - {FIXTURE_SOURCE}


def build(quotes):
    groups = defaultdict(list)
    for item in quotes:
        groups[item.group].append(item)
    rows = []
    for key, items in sorted(groups.items()):
        items.sort(key=lambda q:(q.observed,q.id))
        times = [q.observed for q in items]
        for i, anchor in enumerate(items):
            prior = None
            for index in range(i - 1, -1, -1):
                candidate = items[index]
                if candidate.observed < anchor.observed and candidate.retrieved <= anchor.observed:
                    prior = candidate
                    break
            for horizon in HORIZONS:
                target = anchor.observed + timedelta(days=horizon)
                end = target + WINDOW
                split = "train" if anchor.observed < TRAIN_END else "test"
                cutoff = TRAIN_END if split == "train" else TEST_END
                row = dict(anchor_id=anchor.id, group=key, route=anchor.route, fixture=anchor.fixture,
                           decision_at=anchor.observed.isoformat(), anchor_at=anchor.observed.isoformat(), anchor_retrieved=anchor.retrieved.isoformat(),
                           anchor_minor=anchor.amount, hours_to_departure=(anchor.departure-anchor.observed).total_seconds()/3600,
                           horizon=horizon, target_at=target.isoformat(), window_end=end.isoformat(),
                           prior_direction=direction(prior.amount,anchor.amount) if prior else "flat",
                           prior_id=prior.id if prior else None, split=split, exclusion=None, missing=None,
                           outcome_id=None,outcome_at=None,outcome_retrieved=None,outcome_minor=None,label=None)
                rows.append(row)
                if anchor.retrieved > anchor.observed:
                    row["exclusion"] = "anchor_unavailable_at_issue"
                elif target >= anchor.departure:
                    row["exclusion"] = "target_at_or_after_departure"
                elif anchor.observed >= TEST_END:
                    row["exclusion"] = "outside_study"
                elif end >= cutoff:
                    row["exclusion"] = "window_crosses_cutoff"
                if row["exclusion"]:
                    continue
                j = bisect_left(times, target)
                if j == len(items) or times[j] > end:
                    row["missing"] = "no_comparable_success_in_window"
                    continue
                outcome = items[j]
                if outcome.observed >= anchor.departure:
                    row["missing"] = "quote_at_or_after_departure"
                    continue
                row.update(outcome_id=outcome.id,outcome_at=outcome.observed.isoformat(),
                           outcome_retrieved=outcome.retrieved.isoformat())
                if outcome.retrieved >= cutoff:
                    row["missing"] = "outcome_unavailable_by_cutoff"
                    continue
                row.update(outcome_minor=outcome.amount,label=direction(anchor.amount,outcome.amount))
    train_ids = {r["outcome_id"] for r in rows if r["split"]=="train" and r["label"]}
    if any(r["outcome_id"] in train_ids for r in rows if r["split"]=="test" and r["label"]):
        raise ValueError("Outcome reused across chronological splits")
    return rows


def inventory(quotes):
    groups = defaultdict(set)
    for q in quotes:
        groups[q.group].add(q.observed)
    times = [q.observed.isoformat() for q in quotes]
    return dict(observations=len(quotes),period=[min(times),max(times)] if times else [],
                comparable_itineraries=len(groups),repeated_itineraries=sum(len(s)>1 for s in groups.values()),
                repeat_observation_times=sum(len(s)-1 for s in groups.values()))
