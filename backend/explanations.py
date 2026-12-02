"""Booking-time scenarios for one historical Stage 3 L7 reference option."""
from datetime import date

import pandas as pd
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from . import research

router = APIRouter()


class BookingTimeRequest(BaseModel):
    origin: str
    destination: str
    cabin: str
    searched: date
    departure: date
    comparison_date: date
    option_id: int


def resolve_scenarios(body: BookingTimeRequest):
    try:
        comparison_days = research.booking_horizon(body.comparison_date, body.departure)
        options = research.reference_options(body.origin, body.destination, body.cabin,
                                             body.searched, body.departure)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    selected = options.loc[options.row_id == body.option_id, research.FEATURES]
    if selected.empty:
        raise HTTPException(404, "Reference option unavailable for this journey.")
    if len(selected) != 1:
        raise HTTPException(409, "Reference option is ambiguous for this journey.")
    comparison = selected.copy()
    comparison["Days_left"] = comparison_days
    return selected, comparison


@router.post("/api/explanations/booking-time")
def booking_time(body: BookingTimeRequest):
    selected, comparison = resolve_scenarios(body)
    comparison_days = int(comparison.Days_left.iloc[0])
    original_fare, comparison_fare = research.predict(pd.concat([selected, comparison], ignore_index=True))
    return {
        "option_id": body.option_id, "departure": body.departure,
        "original": {"date": body.searched, "days": int(selected.Days_left.iloc[0]), "fare": float(original_fare)},
        "comparison": {"date": body.comparison_date, "days": comparison_days, "fare": float(comparison_fare)},
        "difference": float(comparison_fare - original_fare),
    }
