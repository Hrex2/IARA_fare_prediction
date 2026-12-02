"""Read-only archive fare aggregates for the Airline Insights panel."""
from functools import lru_cache
from typing import Literal

import pandas as pd
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from . import research

router = APIRouter()
MIN_RECORDS_PER_POINT = 5
MIN_POINTS_PER_SERIES = 5
OBSERVATION_DATE = "2023-01-15"
SERIES_LABEL = "Recorded archive fares · Historical reference"
NOTE = "Archived held-out data from a single observation date, not price tracking."
INR_FIELDS = {"Source", "Destination", "Class", "Airline", "Days_left", "actual_fare"}
GROUP_FIELDS = ["Source", "Destination", "Class", "Airline", "Days_left"]


class LeadPoint(BaseModel):
    daysLeft: int
    meanFare: float
    medianFare: float
    count: int


class AirlineSeries(BaseModel):
    airline: str
    label: str
    points: list[LeadPoint]


class AirlineFaresResponse(BaseModel):
    observationDate: str
    currency: Literal["INR"]
    partition: Literal["held-out interpolation", "held-out extrapolation"]
    daysRange: dict[str, int]
    filters: dict[str, str | None]
    airlines: list[str]
    series: list[AirlineSeries]
    unavailableReason: str | None
    note: str


@lru_cache(maxsize=2)
def _aggregates(partition: Literal["interpolation", "extrapolation"]) -> pd.DataFrame:
    """Aggregate actual recorded fares once per archive partition.

    The prediction export column is deliberately excluded. These values are
    raw observed fares, never model estimates.
    """
    data = research.records(partition)
    missing = INR_FIELDS - set(data.columns)
    if missing:
        raise RuntimeError(f"{partition} export lacks required fields: {sorted(missing)}")
    return (data.groupby(GROUP_FIELDS, dropna=False)["actual_fare"]
            .agg(meanFare="mean", medianFare="median", record_count="size")
            .reset_index())


@lru_cache(maxsize=1)
def _supported_filters() -> tuple[set[str], set[str], set[str], dict[tuple[str, str, str], set[str]]]:
    data = research.records("interpolation")
    cities = set(data.Source) | set(data.Destination)
    cabins = set(data.Class)
    airlines = set(data.Airline)
    combinations = data.groupby(["Source", "Destination", "Class"]).Airline.agg(set).to_dict()
    # A carrier present only in extrapolation remains a valid filter choice.
    extra = research.records("extrapolation")
    cities |= set(extra.Source) | set(extra.Destination)
    cabins |= set(extra.Class)
    airlines |= set(extra.Airline)
    for key, values in extra.groupby(["Source", "Destination", "Class"]).Airline.agg(set).items():
        combinations.setdefault(key, set()).update(values)
    return cities, cabins, airlines, combinations


@router.get("/api/insights/airline-fares", response_model=AirlineFaresResponse,
            summary="Recorded archive fares by airline and days left")
def airline_fares(source: str = Query(...), destination: str = Query(...), cabin: str = Query(...),
                  min_days: int = Query(1, ge=1, le=50), max_days: int = Query(40, ge=1, le=50),
                  airline: str | None = Query(None)):
    if min_days > max_days:
        raise HTTPException(422, "min_days must be less than or equal to max_days.")
    if min_days <= 40 < max_days:
        raise HTTPException(422, "Choose one archive partition at a time: interpolation 1–40 or extrapolation 41–50 days.")
    if min_days >= 41:
        partition = "extrapolation"
        partition_name = "held-out extrapolation"
    else:
        partition = "interpolation"
        partition_name = "held-out interpolation"

    cities, cabins, _, combinations = _supported_filters()
    if source not in cities:
        raise HTTPException(422, f"Unsupported source city: {source}.")
    if destination not in cities:
        raise HTTPException(422, f"Unsupported destination city: {destination}.")
    if cabin not in cabins:
        raise HTTPException(422, f"Unsupported cabin: {cabin}.")
    pair_airlines = combinations.get((source, destination, cabin), set())
    if airline and airline not in pair_airlines:
        raise HTTPException(422, f"Unsupported airline for this route and cabin: {airline}.")

    data = _aggregates(partition)
    route_data = data.loc[(data.Source == source) & (data.Destination == destination) & (data.Class == cabin)]
    available_airlines = sorted(route_data.Airline.unique())
    selected = route_data.loc[route_data.Days_left.between(min_days, max_days)]
    if airline:
        selected = selected.loc[selected.Airline == airline]
    selected = selected.loc[selected.record_count >= MIN_RECORDS_PER_POINT]

    series = []
    for carrier, group in selected.groupby("Airline", sort=True):
        group = group.sort_values("Days_left")
        if len(group) < MIN_POINTS_PER_SERIES:
            continue
        points = [{"daysLeft": int(row.Days_left), "meanFare": float(row.meanFare),
                   "medianFare": float(row.medianFare), "count": int(row.record_count)}
                  for row in group.itertuples(index=False)]
        series.append({"airline": carrier, "label": SERIES_LABEL, "points": points})

    reason = None
    if not series:
        reason = (f"No airline has {MIN_POINTS_PER_SERIES} qualifying lead-time points with at least "
                  f"{MIN_RECORDS_PER_POINT} archive records per point for this route, cabin and range.")
    return {
        "observationDate": OBSERVATION_DATE,
        "currency": "INR",
        "partition": partition_name,
        "daysRange": {"minDays": min_days, "maxDays": max_days},
        "filters": {"source": source, "destination": destination, "cabin": cabin, "airline": airline},
        "airlines": available_airlines,
        "series": series,
        "unavailableReason": reason,
        "note": NOTE,
    }
