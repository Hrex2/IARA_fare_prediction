"""Separate horizon evaluations under the preregistered protocol."""
from collections import Counter, defaultdict

import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import confusion_matrix

from .dataset import CLASSES, HORIZONS, TRAIN_END, TEST_END


def scores(matrix):
    diagonal = matrix.diagonal()
    precision = diagonal / np.maximum(matrix.sum(axis=0),1)
    recall = diagonal / np.maximum(matrix.sum(axis=1),1)
    f1 = 2*diagonal / np.maximum(matrix.sum(axis=0)+matrix.sum(axis=1),1)
    return dict(macro_f1=float(f1.mean()),
                per_class={c:dict(precision=float(p),recall=float(r)) for c,p,r in zip(CLASSES,precision,recall)})


def bootstrap(test, predictions):
    groups = defaultdict(list)
    y = np.array([r["label"] for r in test])
    for i,row in enumerate(test):
        groups[row["group"]].append(i)
    if len(groups)<2:
        return None
    matrices = np.array([[confusion_matrix(y[indices], np.asarray(pred)[indices],labels=CLASSES)
                          for pred in predictions.values()] for indices in groups.values()])
    rng = np.random.default_rng(42)
    gains = []
    for _ in range(1000):
        totals = matrices[rng.integers(len(groups),size=len(groups))].sum(axis=0)
        values = [scores(m)["macro_f1"] for m in totals]
        gains.append(values[0]-max(values[1:]))
    return np.quantile(gains,[.025,.975]).tolist()


def coverage(rows):
    labels = Counter(r["label"] for r in rows if r["label"])
    return dict(eligible_anchors=len(rows), labeled_pairs=sum(labels.values()),
                coverage=sum(labels.values())/len(rows) if rows else None,
                class_counts={c:labels[c] for c in CLASSES})


def features(rows):
    return [[r["anchor_minor"], r["hours_to_departure"], {"flat":0,"fall":-1,"rise":1}[r["prior_direction"]]]
            for r in rows]


def evaluate(rows, *, fixture):
    if any(r["fixture"] != fixture for r in rows):
        raise ValueError("Mixed provenance or incorrect evaluation mode")
    report = dict(mode="fixture workflow diagnostic" if fixture else "permission-filtered production",
                  approval="pending", traveler_status="awaiting observation history",
                  train_end=TRAIN_END.isoformat(),test_end=TEST_END.isoformat(),horizons={})
    for horizon in HORIZONS:
        subset = [r for r in rows if r["horizon"]==horizon]
        summary = {}
        partitions = {}
        for split in ("train","test"):
            split_rows = [r for r in subset if r["split"]==split]
            eligible = [r for r in split_rows if not r["exclusion"]]
            partitions[split] = [r for r in eligible if r["label"]]
            routes = sorted({r["route"] for r in eligible})
            summary[split] = dict(**coverage(eligible),total=len(split_rows),
                                  removed=dict(Counter(r["exclusion"] for r in split_rows if r["exclusion"])),
                                  missing=dict(Counter(r["missing"] for r in eligible if r["missing"])),
                                  routes={route:coverage([r for r in eligible if r["route"]==route]) for route in routes})
        report["horizons"][str(horizon)] = summary
        summary.update(real_performance="not evaluated",release=False)
        train,test = partitions["train"],partitions["test"]
        if not fixture:
            holdout = summary["test"]
            summary["readiness"] = "awaiting observation history"
            summary["provisional_gates_met"] = False
            gates = {
                "coverage_at_least_70_percent": None if holdout["coverage"] is None else holdout["coverage"] >= .70,
                "at_least_100_per_class": min(holdout["class_counts"].values()) >= 100,
                "positive_lower_95_bound": None,
            }
            summary["gates"] = gates
            if not gates["coverage_at_least_70_percent"] or not gates["at_least_100_per_class"]:
                continue
        if not train or not test:
            continue
        train_y=[r["label"] for r in train]
        model=RandomForestClassifier(n_estimators=64,min_samples_leaf=2,random_state=42,n_jobs=1)
        model.fit(features(train),train_y)
        majority=max(CLASSES,key=Counter(train_y).__getitem__)
        predictions=dict(candidate=model.predict(features(test)),always_flat=["flat"]*len(test),
                         training_majority=[majority]*len(test), last_direction=[r["prior_direction"] for r in test])
        interval=bootstrap(test,predictions)
        metrics={name:scores(confusion_matrix([r["label"] for r in test],pred,labels=CLASSES))
                 for name,pred in predictions.items()}
        summary["fixture_diagnostics" if fixture else "real_performance"]=metrics
        summary["paired_gain_interval"]=interval
        if not fixture:
            gates["positive_lower_95_bound"] = None if interval is None else interval[0] > 0
            summary["provisional_gates_met"] = all(gates.values())
            summary["readiness"] = ("awaiting release approval" if summary["provisional_gates_met"]
                                    else "improvement over baseline unconfirmed")
    return report
