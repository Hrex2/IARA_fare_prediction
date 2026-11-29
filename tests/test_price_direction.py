import json
from dataclasses import replace
from datetime import timedelta

import pytest

from backend import observations
from backend.fixture_provider import SOURCE
from research.price_direction import dataset as d
from research.price_direction.evaluation import evaluate
from research.price_direction.fixtures import observations as synthetic


def example(items, anchor, horizon=3):
    return next(r for r in d.build(items) if r["anchor_id"]==anchor.id and r["horizon"]==horizon)


def test_trace_and_inclusive_window():
    quotes=synthetic()
    anchor=next(q for q in quotes if q.id.startswith('["test-0"'))
    three=example(quotes,anchor)
    five=example(quotes,anchor,5)
    assert three["target_at"]=="2026-12-01T03:30:00+00:00"
    assert (three["outcome_minor"],three["label"])==(462500,"rise")
    assert five["target_at"]=="2026-12-03T03:30:00+00:00"
    assert five["outcome_at"]==five["window_end"]
    assert five["label"]=="fall"
    assert three["hours_to_departure"]!=three["horizon"]*24


@pytest.mark.parametrize(("anchor","delta","expected"),[
    (450000,10000,"flat"),(450000,-10000,"flat"),(450000,10001,"rise"),
    (600000,-12001,"fall"),(600000,12000,"flat"),(600001,12000,"flat"),(600001,12001,"rise")])
def test_integer_band(anchor,delta,expected):
    assert d.direction(anchor,anchor+delta)==expected


def test_missing_mismatched_and_after_departure():
    a,b,*_=synthetic()
    assert example([a],a)["missing"]=="no_comparable_success_in_window"
    criteria=json.loads(b.group)[2]
    criteria.update(fare_basis="OTHER")
    different=d.quote("other",True,SOURCE,criteria,b.observed.isoformat(),b.retrieved.isoformat(),b.amount)
    assert example([a,different],a)["outcome_id"] is None
    after=replace(b,observed=b.observed+timedelta(hours=3),retrieved=b.retrieved+timedelta(hours=3))
    a=replace(a,departure=b.observed+timedelta(hours=2))
    assert example([a,after],a)["missing"]=="quote_at_or_after_departure"


def test_retrieval_and_split_leakage():
    a,b,*_=synthetic()
    late=replace(a,retrieved=a.observed+timedelta(minutes=1))
    assert example([late,b],late)["exclusion"]=="anchor_unavailable_at_issue"
    hidden_prior=replace(a,retrieved=b.observed+timedelta(seconds=1))
    assert example([hidden_prior,b],b)["prior_id"] is None
    assert example([a,replace(b,retrieved=d.TRAIN_END)],a)["missing"]=="outcome_unavailable_by_cutoff"
    edge=d.TRAIN_END-timedelta(days=3,hours=6)
    edge_anchor=replace(a,observed=edge,retrieved=edge,departure=d.TEST_END)
    assert example([edge_anchor],edge_anchor)["exclusion"]=="window_crosses_cutoff"


def test_fixture_diagnostics_and_gates():
    rows=d.build(synthetic())
    with pytest.raises(ValueError):
        evaluate(rows,fixture=False)
    report=evaluate(rows,fixture=True)
    for result in report["horizons"].values():
        assert result["real_performance"]=="not evaluated" and not result["release"]
        assert "provisional_gates_met" not in result
        assert set(result["fixture_diagnostics"])=={"candidate","always_flat","training_majority","last_direction"}
        assert len(result["paired_gain_interval"])==2
        assert min(result["test"]["class_counts"].values())>0


def test_permission_and_database_partition(tmp_path,monkeypatch):
    db=tmp_path/"test.sqlite3"
    monkeypatch.setenv("IARA_OBSERVATIONS_DB",str(db))
    observations.migrate()
    observations.ingest("initial")
    quotes=d.load_db(db)
    assert len(quotes)==1 and quotes[0].fixture
    assert not d.approved_sources(db,None)
    manifest=tmp_path/"permission.json"
    manifest.write_text(json.dumps(dict(sha256="wrong",research_use_evidence="fixture test only",approved_sources=[SOURCE])))
    with pytest.raises(ValueError): d.approved_sources(db,manifest)
    import hashlib
    manifest.write_text(json.dumps(dict(sha256=hashlib.sha256(db.read_bytes()).hexdigest(),
                                        research_use_evidence="fixture test only",approved_sources=[SOURCE])))
    assert not d.approved_sources(db,manifest)


def test_outcome_just_beyond_window_is_missing():
    anchor, candidate, *_ = synthetic()
    stamp = anchor.observed + timedelta(days=3, hours=6, microseconds=1)
    late = replace(candidate, observed=stamp, retrieved=stamp)
    row = example([anchor, late], anchor)
    assert row["missing"] == "no_comparable_success_in_window"
    assert row["label"] is None


def test_cli_keeps_fixture_observations_out_of_real_evaluation(tmp_path, monkeypatch, capsys):
    import sys
    from research.price_direction.__main__ import main

    db = tmp_path / "history.sqlite3"
    output = tmp_path / "rows.jsonl"
    monkeypatch.setenv("IARA_OBSERVATIONS_DB", str(db))
    observations.migrate()
    observations.ingest("initial")
    observations.ingest("hour-later")
    monkeypatch.setattr(sys, "argv", ["price_direction", "--db", str(db), "--rows", str(output)])
    main()
    report = json.loads(capsys.readouterr().out)
    assert report["audit"]["fixture"]["observations"] == 2
    assert report["audit"]["production"]["observations"] == 0
    assert output.read_text() == ""
    for horizon in report["horizons"].values():
        assert horizon["real_performance"] == "not evaluated"
        assert horizon["release"] is False


def test_decision_instant_and_empty_production_readiness():
    anchor = synthetic()[0]
    row = example([anchor], anchor)
    assert row["decision_at"] == row["anchor_at"] == anchor.observed.isoformat()
    for summary in evaluate([], fixture=False)["horizons"].values():
        assert summary["test"]["eligible_anchors"] == 0
        assert summary["test"]["coverage"] is None
        assert summary["readiness"] == "awaiting observation history"
        assert summary["gates"] == {"coverage_at_least_70_percent": None,
                                    "at_least_100_per_class": False,
                                    "positive_lower_95_bound": None}
