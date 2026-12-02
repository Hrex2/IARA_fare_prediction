"""Read-only normalized live flight search. Disabled unless an approved adapter is configured."""
from datetime import date, datetime, timezone
from math import isfinite
import os
from typing import Protocol
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from . import research as r
from .watches import clock

router = APIRouter(prefix="/api/flights", tags=["flight discovery"])
INDIA = ZoneInfo("Asia/Kolkata")


def india_today():
    return clock().astimezone(INDIA).date()


class SearchCriteria(BaseModel):
    origin: str = Field(min_length=1, max_length=40)
    destination: str = Field(min_length=1, max_length=40)
    departure: date
    cabin: str = Field(min_length=1, max_length=40)
    adults: int = Field(default=1, ge=1, le=9)
    non_stop: bool = False
    currency: str = "INR"

    @model_validator(mode="after")
    def supported_search(self):
        catalog = r.catalog()
        if self.origin not in set(catalog.Source) or self.destination not in set(catalog.Destination):
            raise ValueError("Choose a supported origin and destination.")
        if self.origin == self.destination:
            raise ValueError("Origin and destination must be different.")
        if self.cabin not in set(catalog.Class):
            raise ValueError("Choose a supported cabin.")
        if self.currency != "INR":
            raise ValueError("Only INR is supported.")
        lead = (self.departure - india_today()).days
        if not 1 <= lead <= r.HORIZON:
            raise ValueError("Choose a departure 1 to 40 days from today for live search.")
        return self


class ProviderOption(BaseModel):
    model_config = ConfigDict(extra="forbid")
    origin: str
    destination: str
    airline: str = Field(min_length=1, max_length=100)
    flight_number: str | None = Field(default=None, max_length=20)
    departure_at: datetime
    arrival_at: datetime
    duration_minutes: int = Field(gt=0, le=2000)
    stops: int = Field(ge=0, le=10)
    cabin: str
    currency: str
    fare: float = Field(gt=0, allow_inf_nan=False)
    baggage: str | None = Field(default=None, max_length=200)
    external_url: str | None = Field(default=None, max_length=2048)

    @field_validator("departure_at", "arrival_at")
    @classmethod
    def aware_times(cls, value):
        if value.utcoffset() is None:
            raise ValueError("Flight times must include a timezone.")
        return value

    @model_validator(mode="after")
    def valid_timing(self):
        if self.arrival_at <= self.departure_at:
            raise ValueError("Arrival must be after departure.")
        return self


class ProviderResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    adults: int = Field(ge=1, le=9)
    options: list[ProviderOption] = Field(max_length=250)


class FlightSearchProvider(Protocol):
    def search(self, criteria: SearchCriteria) -> list[ProviderOption]: ...


class NormalizedHttpProvider:
    """Adapter for an approved server-side endpoint using the documented normalized schema."""

    def __init__(self, url: str, name: str, token: str | None):
        parsed = urlsplit(url)
        if parsed.scheme != "https" and os.getenv("IARA_ENV", "development") == "production":
            raise HTTPException(503, "Live flight search is unavailable: provider URL must use HTTPS.")
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            raise HTTPException(503, "Live flight search provider configuration is invalid.")
        self.url, self.name, self.token = url, name, token

    def search(self, criteria: SearchCriteria) -> list[ProviderOption]:
        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        params = criteria.model_dump(mode="json")
        params["non_stop"] = str(criteria.non_stop).lower()
        try:
            chunks = bytearray()
            with httpx.stream("GET", self.url, params=params, headers=headers, timeout=5.0) as response:
                response.raise_for_status()
                content_length = response.headers.get("content-length")
                if content_length and int(content_length) > 2_000_000:
                    raise ValueError("Provider response exceeds the 2 MB limit.")
                for chunk in response.iter_bytes(chunk_size=64 * 1024):
                    if len(chunks) + len(chunk) > 2_000_000:
                        raise ValueError("Provider response exceeds the 2 MB limit.")
                    chunks.extend(chunk)
            parsed = ProviderResponse.model_validate_json(bytes(chunks))
            if parsed.adults != criteria.adults:
                raise ValueError("Provider response passenger count does not match the search.")
        except (httpx.HTTPError, ValueError, TypeError, ValidationError) as error:
            raise HTTPException(503, "Live flight search provider is temporarily unavailable or returned invalid data.") from error
        options = []
        for option in parsed.options:
            if (option.origin != criteria.origin or option.destination != criteria.destination
                    or option.cabin != criteria.cabin or option.currency != criteria.currency
                    or option.departure_at.astimezone(INDIA).date() != criteria.departure
                    or (criteria.non_stop and option.stops != 0)):
                continue
            if option.external_url and not trusted_external_url(option.external_url):
                option = option.model_copy(update={"external_url": None})
            options.append(option)
        return options


def trusted_external_url(value: str) -> bool:
    try:
        parsed = urlsplit(value)
        hosts = {item.strip().lower() for item in os.getenv("IARA_FLIGHT_REDIRECT_HOSTS", "www.google.com").split(",") if item.strip()}
        host = (parsed.hostname or "").lower()
        return (parsed.scheme == "https" and not parsed.username and not parsed.password
                and parsed.port in (None, 443) and any(host == allowed or host.endswith("." + allowed) for allowed in hosts))
    except ValueError:
        return False


def configured_provider() -> FlightSearchProvider | None:
    enabled_value = os.getenv("IARA_FLIGHT_SEARCH_ENABLED", "false").strip().lower()
    if enabled_value not in {"true", "false"}:
        raise HTTPException(503, "Live flight search configuration is invalid.")
    enabled = enabled_value == "true"
    url = os.getenv("IARA_FLIGHT_SEARCH_URL", "").strip()
    if not enabled or not url:
        return None
    name = os.getenv("IARA_FLIGHT_SEARCH_PROVIDER", "").strip()
    if not name:
        raise HTTPException(503, "Live flight search provider configuration is incomplete.")
    return NormalizedHttpProvider(url, name, os.getenv("IARA_FLIGHT_SEARCH_TOKEN"))


def prediction_for(criteria: SearchCriteria, option: ProviderOption):
    lead = (criteria.departure - india_today()).days
    if criteria.adults != 1:
        return None, "The saved model accepts one adult; passenger count is not a model input."
    if not 1 <= lead <= r.HORIZON:
        return None, "The departure is outside the saved model's 1–40 day horizon."
    catalog = r.catalog()
    if (criteria.origin not in set(catalog.Source) or criteria.destination not in set(catalog.Destination)
            or criteria.cabin not in set(catalog.Class) or option.airline not in set(catalog.Airline)):
        return None, "The live itinerary includes a category not represented in the saved model."
    duration = option.duration_minutes / 60
    frame = __import__("pandas").DataFrame([{
        "Class": criteria.cabin, "Source": criteria.origin, "Destination": criteria.destination,
        "Days_left": lead, "Journey_day": r.WEEKDAYS[criteria.departure.weekday()],
        "Duration_in_hours": duration, "Airline": option.airline,
    }], columns=r.FEATURES)
    value = float(r.predict(frame)[0])
    if not isfinite(value):
        return None, "The saved model could not produce a finite estimate for this itinerary."
    return value, None


@router.get("/search")
def search_flights(origin: str = Query(min_length=1, max_length=40),
                   destination: str = Query(min_length=1, max_length=40),
                   departure: date = Query(), cabin: str = Query(min_length=1, max_length=40),
                   adults: int = Query(default=1, ge=1, le=9), non_stop: bool = False,
                   currency: str = "INR"):
    try:
        criteria = SearchCriteria(origin=origin, destination=destination, departure=departure,
                                  cabin=cabin, adults=adults, non_stop=non_stop, currency=currency)
    except ValidationError as error:
        raise HTTPException(422, error.errors()[0]["msg"]) from error
    provider = configured_provider()
    if provider is None:
        raise HTTPException(503, "Live flight search is unavailable because no approved provider is configured.")
    options = provider.search(criteria)
    checked_at = datetime.now(timezone.utc).isoformat()
    result = []
    for option in options:
        estimate, unavailable = prediction_for(criteria, option)
        result.append({
            "airline": option.airline, "flightNumber": option.flight_number,
            "departureAt": option.departure_at.isoformat(), "arrivalAt": option.arrival_at.isoformat(),
            "durationMinutes": option.duration_minutes, "stops": option.stops,
            "cabin": option.cabin, "baggage": option.baggage,
            "fare": option.fare, "currency": option.currency,
            "modelEstimate": estimate, "modelUnavailableReason": unavailable,
            "externalUrl": option.external_url,
        })
    return {"status": "available", "provider": provider.name, "checkedAt": checked_at,
            "criteria": criteria.model_dump(mode="json"), "options": result,
            "availabilityNote": "External flight information can change. IARA does not sell tickets or manage reservations."}
