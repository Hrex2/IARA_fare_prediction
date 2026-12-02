"""Bounded, in-memory Random Forest experiments with the IARA feature schema."""
from csv import DictReader, Error as CsvError
from functools import lru_cache
from io import StringIO
from threading import Lock
from typing import Annotated, Literal
from zipfile import ZipFile

import numpy as np
import pandas as pd
from fastapi import APIRouter, Body, HTTPException, Query, Response

from . import research

router = APIRouter(prefix="/api/model-lab")
_training_slot = Lock()
MAX_UPLOAD_BYTES = 48 * 1024
MIN_UPLOAD_ROWS = 30
MAX_UPLOAD_ROWS = 1000
MIN_GROUPS = 20
TEST_SEED = 42
ORIGINAL_TEST_PERCENT = 10
PARAMETERS = {
    "n_estimators": (5, 60),
    "max_depth": (2, 20),
    "min_samples_split": (2, 40),
    "min_samples_leaf": (1, 25),
    "max_features_percent": (25, 100),
    "test_percent": (10, 40),
}


def original_settings():
    forest = research.model().named_steps["regressor"]
    return {
        "n_estimators": forest.n_estimators,
        "max_depth": forest.max_depth,
        "min_samples_split": forest.min_samples_split,
        "min_samples_leaf": forest.min_samples_leaf,
        "max_features_percent": round(forest.max_features * 100),
        "test_percent": ORIGINAL_TEST_PERCENT,
    }


@lru_cache(maxsize=1)
def example_data():
    with ZipFile(research.ARCHIVE) as archive, archive.open("L7_interpolation.csv.gz") as member:
        # Keep every 20th data row, in archive order, with an upper bound on the training workload.
        return pd.read_csv(
            member, compression="gzip", usecols=[*research.FEATURES, "actual_fare", "group"],
            skiprows=lambda row: row % 20 != 0, nrows=2000, keep_default_na=False,
            float_precision="round_trip",
        ).rename(columns={"actual_fare": "Fare"})


@router.get("")
def lab_config():
    example = example_data()
    preview = example[["Source", "Destination", "Class", "Days_left", "Fare"]].head(3)
    return {
        "original": original_settings(),
        "limits": {key: {"min": lo, "max": hi} for key, (lo, hi) in PARAMETERS.items()},
        "features": research.FEATURES,
        "example_rows": len(example),
        "example_preview": preview.to_dict("records"),
        "max_upload_bytes": MAX_UPLOAD_BYTES,
        "min_upload_rows": MIN_UPLOAD_ROWS,
        "max_upload_rows": MAX_UPLOAD_ROWS,
        "min_groups": MIN_GROUPS,
    }


@router.get("/sample.csv")
def upload_sample():
    content = example_data().loc[:, [*research.FEATURES, "Fare"]].iloc[::10].to_csv(index=False)
    return Response(content, media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="iara-lab-sample.csv"'})


def number(row, field, row_number, maximum):
    try:
        value = float(row.get(field) or "")
    except ValueError:
        value = float("nan")
    if not 0 < value <= maximum:
        raise HTTPException(422, f"Record {row_number}: {field} must be a positive number up to {maximum:g}.")
    return value


def read_upload(payload: bytes):
    if len(payload) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "CSV files must be 48 KiB or smaller.")
    try:
        text = payload.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise HTTPException(422, "Save the CSV as UTF-8 and try again.") from error
    if "\0" in text:
        raise HTTPException(422, "Upload a UTF-8 CSV text file.")

    records = []
    reader = DictReader(StringIO(text, newline=""), strict=True)
    try:
        headers = reader.fieldnames or []
        if len(set(headers)) != len(headers):
            raise HTTPException(422, "CSV column names must be unique.")
        missing = [feature for feature in research.FEATURES if feature not in headers]
        if missing:
            raise HTTPException(422, "Missing CSV columns: " + ", ".join(missing) + ".")
        fare_columns = [column for column in ("Fare", "actual_fare") if column in headers]
        if len(fare_columns) != 1:
            raise HTTPException(422, "Include exactly one fare column: Fare or actual_fare, in INR.")
        for row_number, row in enumerate(reader, start=1):
            if row_number > MAX_UPLOAD_ROWS:
                raise HTTPException(422, f"Use at most {MAX_UPLOAD_ROWS:,} data records.")
            if None in row or any(value is None for value in row.values()):
                raise HTTPException(422, f"Record {row_number} has a different number of fields than the header.")
            details = {}
            for field in ("Class", "Source", "Destination", "Journey_day", "Airline"):
                details[field] = row[field].strip()
                if not 1 <= len(details[field]) <= 80:
                    raise HTTPException(422, f"Record {row_number}: {field} must contain 1–80 characters.")
            if details["Source"].casefold() == details["Destination"].casefold():
                raise HTTPException(422, f"Record {row_number}: the origin and destination must differ.")
            details["Journey_day"] = details["Journey_day"].title()
            if details["Journey_day"] not in research.WEEKDAYS:
                raise HTTPException(422, f"Record {row_number}: Journey_day must be a weekday name, such as Monday.")
            days = number(row, "Days_left", row_number, research.HORIZON)
            if not days.is_integer():
                raise HTTPException(422, f"Record {row_number}: Days_left must be a whole number.")
            details["Days_left"] = int(days)
            details["Duration_in_hours"] = number(row, "Duration_in_hours", row_number, 72)
            details["Fare"] = number(row, fare_columns[0], row_number, 10_000_000)
            records.append(details)
    except CsvError as error:
        raise HTTPException(422, "Could not parse the CSV. Check the separators and quoted fields.") from error

    if len(records) < MIN_UPLOAD_ROWS:
        raise HTTPException(422, f"Include at least {MIN_UPLOAD_ROWS} data records.")
    data = pd.DataFrame.from_records(records)
    # With no trusted dated-flight ID, group identical inputs, even if their targets differ.
    data["group"] = data.groupby(research.FEATURES, sort=True).ngroup()
    if data["group"].nunique() < MIN_GROUPS:
        raise HTTPException(422, f"Include at least {MIN_GROUPS} distinct sets of flight inputs.")
    return data


def split_rows(data, test_percent):
    from sklearn.model_selection import GroupShuffleSplit

    splitter = GroupShuffleSplit(n_splits=1, test_size=test_percent / 100, random_state=TEST_SEED)
    return next(splitter.split(data, groups=data["group"]))


def train_and_score(data, settings, train, holdout, shared):
    from sklearn.base import clone
    from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error

    parameters = {
        "regressor__" + key: settings[key]
        for key in ("n_estimators", "max_depth", "min_samples_split", "min_samples_leaf")
    }
    parameters["regressor__max_features"] = settings["max_features_percent"] / 100
    parameters["regressor__n_jobs"] = 1
    model = clone(research.model()).set_params(**parameters)
    features = data.loc[:, research.FEATURES]
    model.fit(features.iloc[train], data["Fare"].iloc[train])
    prediction = model.predict(features.iloc[shared])
    actual = data["Fare"].iloc[shared]
    scores = {
        "settings": settings,
        "train_rows": len(train),
        "holdout_rows": len(holdout),
        "metrics": {
            "mae": mean_absolute_error(actual, prediction),
            "rmse": root_mean_squared_error(actual, prediction),
            "r2": r2_score(actual, prediction) if actual.nunique() > 1 else None,
        },
    }
    return scores, prediction


@router.post("/run")
def run_experiment(
    response: Response,
    dataset: Literal["archive", "upload"] = "archive",
    n_estimators: Annotated[int | None, Query(ge=5, le=60)] = None,
    max_depth: Annotated[int | None, Query(ge=2, le=20)] = None,
    min_samples_split: Annotated[int | None, Query(ge=2, le=40)] = None,
    min_samples_leaf: Annotated[int | None, Query(ge=1, le=25)] = None,
    max_features_percent: Annotated[int | None, Query(ge=25, le=100)] = None,
    test_percent: Annotated[int | None, Query(ge=10, le=40)] = None,
    payload: Annotated[bytes, Body(media_type="text/csv")] = b"",
):
    baseline_settings = original_settings()
    changes = {
        "n_estimators": n_estimators, "max_depth": max_depth, "min_samples_split": min_samples_split,
        "min_samples_leaf": min_samples_leaf, "max_features_percent": max_features_percent, "test_percent": test_percent,
    }
    trial_settings = {**baseline_settings, **{key: value for key, value in changes.items() if value is not None}}
    if not _training_slot.acquire(blocking=False):
        raise HTTPException(429, "A Model Lab run is already in progress. Try again shortly.")
    try:
        if dataset == "archive" and payload:
            raise HTTPException(422, "Select CSV upload to use a file.")
        data = read_upload(payload) if dataset == "upload" else example_data()
        baseline_train, baseline_test = split_rows(data, baseline_settings["test_percent"])
        trial_train, trial_test = split_rows(data, trial_settings["test_percent"])
        shared = np.intersect1d(baseline_test, trial_test)
        baseline, baseline_predictions = train_and_score(data, baseline_settings, baseline_train, baseline_test, shared)
        if trial_settings == baseline_settings:
            trial, trial_predictions = baseline, baseline_predictions
        else:
            trial, trial_predictions = train_and_score(data, trial_settings, trial_train, trial_test, shared)
        response.headers["Cache-Control"] = "no-store"
        return {
            "dataset": dataset,
            "rows": len(data),
            "groups": int(data["group"].nunique()),
            "shared_test_rows": len(shared),
            "baseline": baseline,
            "trial": trial,
            "predictions": [
                {"recorded": float(recorded), "baseline": float(original), "trial": float(changed)}
                for recorded, original, changed in zip(
                    data["Fare"].iloc[shared], baseline_predictions, trial_predictions, strict=True
                )
            ],
        }
    finally:
        _training_slot.release()
