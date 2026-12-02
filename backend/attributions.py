"""On-demand explanations in INR for the resolved booking-time scenario."""
from time import perf_counter
from typing import Literal

from fastapi import APIRouter, HTTPException

from . import research
from .explanations import BookingTimeRequest, resolve_scenarios

router = APIRouter()
SEED = 1528
NUMERIC = {"Days_left", "Duration_in_hours"}


def shap_breakdown(frame, fare):
    import shap
    import numpy as np

    pipeline = research.model()
    prep = pipeline.named_steps["preprocessor"]
    transformed = prep.transform(frame)
    if hasattr(transformed, "toarray"):
        transformed = transformed.toarray()
    explainer = shap.TreeExplainer(pipeline.named_steps["regressor"],
                                   feature_perturbation="tree_path_dependent")
    values = np.asarray(explainer.shap_values(transformed)).reshape(-1)
    grouped = {}
    for name, transformer, columns in prep.transformers_:
        chunk = values[prep.output_indices_[name]]
        if name == "cat":
            # The saved encoder emits one indicator for every fitted category.
            widths = [len(categories) for categories in transformer.categories_]
            if sum(widths) != len(chunk):
                raise ValueError("Unsupported categorical encoding")
            for col, group in zip(columns, np.split(chunk, np.cumsum(widths)[:-1]), strict=True):
                grouped[col] = float(group.sum())
        else:
            grouped.update(zip(columns, map(float, chunk), strict=True))
    base = float(np.asarray(explainer.expected_value).item())
    if set(grouped) != set(research.FEATURES) or not np.isclose(
            base + sum(grouped.values()), fare, rtol=0, atol=1e-5):
        raise ValueError("Breakdown does not reconstruct the pipeline estimate")
    return {"reference": base, "contributions": grouped}


def lime_local(frame, fare):
    """Empirical-neighborhood LIME. All black-box evaluations are real catalog journeys."""
    import numpy as np
    from sklearn.linear_model import Ridge

    catalog = research.catalog()
    pool = catalog.loc[catalog.Days_left.between(1, research.HORIZON), research.FEATURES]
    pool = pool.drop_duplicates()
    sample = pool.sample(n=min(8192, len(pool)), random_state=SEED)
    if len(sample) < 40:
        return {"adequate": False, "reason": "Too few comparable neighborhood journeys.", "factors": []}
    anchor = frame.iloc[0]
    columns, distances, point = [], [], []
    for feature in research.FEATURES:
        values = sample[feature]
        if feature in NUMERIC:
            scale = max(float(values.std()), 1e-6)
            encoded = (values.to_numpy() - anchor[feature]) / scale
            columns.append(encoded)
            distances.append(encoded ** 2)
            point.append(0.)
        else:
            equal = (values == anchor[feature]).to_numpy(dtype=float)
            columns.append(equal)
            distances.append(1 - equal)
            point.append(1.)
    distance = np.sum(distances, axis=0)
    indices = np.argsort(distance, kind="stable")[:512]
    x = np.column_stack(columns)[indices]
    weights = np.exp(-distance[indices] / 1.5)
    y = research.predict(sample.iloc[indices])
    train = np.arange(len(indices)) % 5 != 0
    if train.sum() < 30 or (~train).sum() < 8:
        return {"adequate": False, "reason": "Too few comparable neighborhood journeys.", "factors": []}
    fit = Ridge(alpha=0.1).fit(x[train], y[train], sample_weight=weights[train])
    score = float(fit.score(x[~train], y[~train], sample_weight=weights[~train]))
    estimate = float(fit.predict([point])[0])
    adequate = score >= 0.5 and abs(estimate - fare) <= max(100, .1 * fare)
    # Center coefficients at the kernel-weighted neighborhood mean for signed INR effects.
    effects = fit.coef_ * (point - np.average(x[train], axis=0, weights=weights[train]))
    factors = sorted(zip(research.FEATURES, map(float, effects)), key=lambda pair: -abs(pair[1]))
    return {"estimate": estimate, "difference": estimate-fare, "score": score, "adequate": adequate,
            "reason": None if adequate else "The local approximation is too weak to rank factors.",
            "factors": factors[:3] if adequate else [], "neighbors": len(indices)}


@router.post("/api/explanations/{method}")
def attribution(method: Literal["shap", "lime"], body: BookingTimeRequest):
    _, frame = resolve_scenarios(body)
    fare = float(research.predict(frame)[0])
    start = perf_counter()
    try:
        data = shap_breakdown(frame, fare) if method == "shap" else lime_local(frame, fare)
    except Exception as error:
        raise HTTPException(503, f"{method.upper()} explanation unavailable for this scenario.") from error
    return dict(data, fare=fare, option_id=body.option_id, booking_date=body.comparison_date,
                departure=body.departure, runtime_seconds=perf_counter()-start)
