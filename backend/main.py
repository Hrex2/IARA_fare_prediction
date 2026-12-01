from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import FastAPI, HTTPException, Response
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from starlette.exceptions import HTTPException as StaticError

from . import research as r
from .attributions import router as attribution_router
from .explanations import router as explanation_router
from .insights import router as insights_router
from .observations import router as observations_router
from .watches import clock, router as watches_router
from .quotes import observation, provider_configured

@asynccontextmanager
async def lifespan(_app):
    r.catalog()
    r.metrics()
    r.model()
    yield


app = FastAPI(title="IARA Flight Fare Research", lifespan=lifespan)
app.include_router(observations_router)
app.include_router(watches_router)
app.include_router(explanation_router)
app.include_router(attribution_router)
app.include_router(insights_router)
Partition = Literal["interpolation", "extrapolation"]


@app.get("/api/config")
def config():
    today = clock().astimezone(ZoneInfo("Asia/Kolkata")).date()
    catalog = r.catalog()
    return {"today": today, "researchDate": r.BOOKING, "horizon": r.HORIZON,
            "defaultDeparture": today + timedelta(days=12),
            "cities": sorted(set(catalog.Source) | set(catalog.Destination)),
            "cabins": sorted(catalog.Class.unique()), "metrics": r.metrics(), "features": r.FEATURES}


def search_data(origin, destination, cabin, searched, departure, view):
    try:
        options = r.estimate(origin, destination, cabin, searched, departure)
        days = r.calendar(origin, destination, cabin, searched, departure, view, options) if view != "day" else []
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    return {"options": options, "days": days, "daysLeft": (departure - searched).days}


@app.get("/api/fares")
def fares(origin: str, destination: str, cabin: str, searched: date, departure: date,
          view: Literal["day", "week", "month"] = "day"):
    return search_data(origin, destination, cabin, searched, departure, view)


@app.get("/api/observation")
def quote(origin: str, destination: str, cabin: str, searched: date, departure: date, option: int = 0):
    if searched == r.BOOKING or not provider_configured():
        return None
    options = search_data(origin, destination, cabin, searched, departure, "day")["options"]
    if not 0 <= option < len(options):
        return None
    return observation(origin, destination, departure, cabin, options[option])


@app.get("/api/examples")
def examples(response: Response, partition: Partition = "interpolation", random: bool = False,
             query: str = ""):
    response.headers["Cache-Control"] = "no-store"
    data = r.records(partition)
    if query:
        fields = data.row_id.astype(str) + " " + data.Source + " " + data.Destination + " " + data.Flight_code
        data = data[fields.str.contains(query.strip(), case=False, regex=False)]
    selection = data.sample(n=1) if random and len(data) else data.head(25)
    return [r.test_details(row) for row in selection.itertuples()]


@app.post("/api/examples/{row_id}/reveal")
def reveal(row_id: int, partition: Partition = "interpolation"):
    data = r.records(partition)
    example = data[data.row_id == row_id]
    if example.empty:
        raise HTTPException(404, "Held-out example unavailable.")
    model_fare = float(r.predict(example)[0])
    recorded = float(example.actual_fare.iloc[0])
    return {"prediction": model_fare, "recorded": recorded, "difference": model_fare - recorded}


dist = Path(__file__).resolve().parents[1] / "dist"
if dist.is_dir():
    def frontend_entry():
        return FileResponse(dist / "index.html")

    for path in ("/explore", "/research", "/research/paper", "/explain", "/watches"):
        app.add_api_route(path, frontend_entry, methods=["GET"], include_in_schema=False)

    class FrontendFiles(StaticFiles):
        async def get_response(self, path, scope):
            try:
                return await super().get_response(path, scope)
            except StaticError as exc:
                accepts = dict(scope["headers"]).get(b"accept", b"")
                if (exc.status_code == 404 and b"text/html" in accepts
                        and scope["path"].lstrip("/").split("/")[0] not in {"api", "assets"}
                        and not Path(path).suffix):
                    return FileResponse(dist / "index.html", status_code=404)
                raise

    app.mount("/", FrontendFiles(directory=dist, html=True), name="frontend")
