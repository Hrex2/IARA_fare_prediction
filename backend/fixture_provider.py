"""Synthetic provider for the December acceptance scenario. All times are fixed."""
from copy import deepcopy

SOURCE = "IARA fixture provider"
SEARCH_ID = "dec04-del-bom"
CRITERIA = {
    "date": "2026-12-04", "origin": "DEL", "destination": "BOM",
    "flight": "AI805", "cabin": "Economy", "currency": "INR",
    "fare_basis": "FIXTURE-ONEWAY-1ADT-TAX-INCLUDED-NONREFUNDABLE-15KG",
    "itinerary": [{"origin": "DEL", "destination": "BOM", "marketing_flight": "AI805",
                   "operating_flight": "AI805", "departs_at": "2026-12-04T08:00:00+05:30",
                   "arrives_at": "2026-12-04T10:15:00+05:30"}],
}
CASES = ("initial", "hour-later", "wrong-itinerary", "wrong-cabin",
         "wrong-currency", "wrong-basis", "failure")


WATCH_CASES = ("drop", "alternate")


def search(case):
    criteria = deepcopy(CRITERIA)
    if case == "alternate":
        criteria.update(date="2026-12-05", flight="AI807")
        leg = criteria["itinerary"][0]
        leg.update(marketing_flight="AI807", operating_flight="AI807")
        for field in ("departs_at", "arrives_at"):
            leg[field] = leg[field].replace("12-04", "12-05")
        return criteria, "dec05-del-bom"
    return criteria, SEARCH_ID


def check(case):
    hour = 9 + (CASES + WATCH_CASES).index(case)
    timestamp = f"2026-11-28T{hour:02d}:00:00+05:30"
    if case == "failure":
        return timestamp, None
    quote = dict(search(case)[0], source=SOURCE, exact_itinerary=True,
                 amount=4499 if case in WATCH_CASES else 4500, observed_at=timestamp)
    if case == "wrong-itinerary":
        quote["itinerary"][0]["operating_flight"] = "AI999"
    elif case == "wrong-cabin":
        quote["cabin"] = "Business"
    elif case == "wrong-currency":
        quote["currency"] = "USD"
    elif case == "wrong-basis":
        quote["fare_basis"] = "REFUNDABLE"
    return timestamp, quote
