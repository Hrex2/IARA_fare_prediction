"""Deterministic synthetic quotes. Never import into a production observation database."""
from copy import deepcopy
from datetime import timedelta

from backend.fixture_provider import CRITERIA, SOURCE
from .dataset import instant, quote


def observations():
    rows = []
    for cohort, anchor in (("train", "2026-11-01"), ("test", "2026-11-28")):
        start = instant(anchor+"T03:30:00+00:00")
        for i, delta in enumerate((12500, -15000, 10000, -10000, 0, 15001)):
            criteria = deepcopy(CRITERIA)
            departure = (start + timedelta(days=6)).date().isoformat()
            criteria.update(date=departure,flight=f"AI{805+i}")
            leg = criteria["itinerary"][0]
            leg.update(marketing_flight=criteria["flight"], operating_flight=criteria["flight"],
                       departs_at=departure+"T08:00:00+05:30",arrives_at=departure+"T10:15:00+05:30")
            for hours, change in [(0,0),(72,delta),(73,90000),(126,-delta)]:
                stamp=(start+timedelta(hours=hours)).isoformat()
                rows.append(quote(f"{cohort}-{i}",True,SOURCE,criteria,stamp,stamp,450000+change))
    return rows
