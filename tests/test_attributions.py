import pytest
from fastapi.testclient import TestClient

from backend import research
from backend.main import app

client = TestClient(app)
journey = dict(origin="Delhi", destination="Mumbai", cabin="Economy", searched="2026-11-28",
               departure="2026-12-04", option_id=1528)


@pytest.mark.parametrize("booking,expected,adequate", [
    ("2026-11-28", 5986.267000873479, True), ("2026-12-03", 6071.603575893005, False)])
def test_explain_selected_forest_scenario(booking, expected, adequate):
    body = dict(journey, comparison_date=booking)
    shap = client.post("/api/explanations/shap", json=body).json()
    assert shap["fare"] == pytest.approx(expected, abs=1e-8)
    assert set(shap["contributions"]) == set(research.FEATURES)
    assert shap["reference"] + sum(shap["contributions"].values()) == pytest.approx(expected, abs=1e-5)
    lime = client.post("/api/explanations/lime", json=body).json()
    again = client.post("/api/explanations/lime", json=body).json()
    assert lime["estimate"] == again["estimate"]
    assert lime["factors"] == again["factors"]
    assert lime["difference"] == lime["estimate"] - shap["fare"]
    assert lime["adequate"] is adequate and bool(lime["factors"]) is adequate
    assert lime["booking_date"] == shap["booking_date"] == booking



def test_indicators_group_by_fitted_column_names():
    import numpy as np
    import shap
    from backend.explanations import BookingTimeRequest, resolve_scenarios
    from backend.attributions import shap_breakdown

    body = BookingTimeRequest(**journey, comparison_date="2026-11-28")
    _, frame = resolve_scenarios(body)
    pipe = research.model()
    prep = pipe.named_steps["preprocessor"]
    encoded = prep.transform(frame)
    if hasattr(encoded, "toarray"):
        encoded = encoded.toarray()
    values = shap.TreeExplainer(pipe.named_steps["regressor"],
                                feature_perturbation="tree_path_dependent").shap_values(encoded)[0]
    names = prep.get_feature_names_out()
    groups = shap_breakdown(frame, research.predict(frame)[0])["contributions"]
    for feature in research.FEATURES:
        mask = np.array([name == "num__"+feature or name.startswith("cat__"+feature+"_") for name in names])
        assert mask.any()
        assert groups[feature] == pytest.approx(values[mask].sum())


def test_small_lime_neighborhood_suppresses_ranking(monkeypatch):
    from backend.attributions import lime_local
    frame = research.catalog().iloc[:1][research.FEATURES]
    monkeypatch.setattr(research, "catalog", lambda: frame)
    result = lime_local(frame, research.predict(frame)[0])
    assert result["adequate"] is False and result["factors"] == []
