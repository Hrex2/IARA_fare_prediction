from __future__ import annotations

import hashlib
import json
import pickle
import shutil
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import pandas as pd

import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend import research



OUTPUT = ROOT / "artifacts" / "public"
MODEL_NAME = "IARA_Stage3_L7_Random_Forest.pkl"
DATASET_NAME = "IARA_L7_heldout_interpolation.csv"
NOTEBOOK_NAME = "IARA_Fare_Prediction_Reproducibility.ipynb"
ZIP_NAME = "IARA_Research_Artifacts.zip"
VERSION = "Stage 3 L7 · archive snapshot 2023-01-15 · artifact revision 1"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def notebook() -> dict:
    cells = [
        ("markdown", "# IARA flight-fare model reproducibility\n\nThis notebook loads the **saved Stage 3 L7 Random Forest pipeline** included with this artifact set. It does not train or update a model. The accompanying CSV is the held-out interpolation archive, **not training data**.\n\nThe fitted pipeline expects seven columns in exactly this order: `Class`, `Source`, `Destination`, `Days_left`, `Journey_day`, `Duration_in_hours`, `Airline`. Predictions are historical model estimates, not live fares or guaranteed prices."),
        ("markdown", "## Provenance and limitations\n\nThe run manifest identifies Kaggle dataset `yashdharme36/airfare-ml-predicting-flight-fares` (CC0: Public Domain, source snapshot last updated 2023-03-16) and a research booking date of 2023-01-15. IARA's checked-in run bundle does not contain the original raw training CSV or the referenced `fit_sample_ids.csv`, so this package does not claim to reproduce model fitting. The included CSV contains only the L7 held-out interpolation partition (1–40 days); it is useful for reproducibility checks and examples, and must not be treated as training data. The evaluation is retrospective and based on one booking date."),
        ("code", "%pip install scikit-learn==1.6.1 pandas==2.2.3 numpy==2.2.6 joblib==1.4.2 shap==0.49.1"),
        ("markdown", "## Load the three files\n\nUpload the `.pkl` model and `.csv` dataset downloaded from IARA. Do not load pickle files from an untrusted source: pickle may execute code during loading."),
        ("code", "from google.colab import files\nuploaded = files.upload()\nmodel_path = next(name for name in uploaded if name.endswith('.pkl'))\ncsv_path = next(name for name in uploaded if name.endswith('.csv'))\nprint('Model:', model_path, 'Dataset:', csv_path)"),
        ("code", "import pickle\nimport pandas as pd\nimport sklearn\n\nwith open(model_path, 'rb') as stream:\n    pipeline = pickle.load(stream)\ndata = pd.read_csv(csv_path, keep_default_na=False, float_precision='round_trip')\nFEATURES = ['Class', 'Source', 'Destination', 'Days_left', 'Journey_day', 'Duration_in_hours', 'Airline']\nprint('scikit-learn:', sklearn.__version__)\nprint('shape:', data.shape)\nprint(data.dtypes)\nprint('available columns:', data.columns.tolist())\nprint('required feature order:', FEATURES)"),
        ("markdown", "## Existing preprocessing and sample prediction\n\nThe artifact is the fitted scikit-learn `Pipeline`, including its fitted categorical encoder and Random Forest. Supply the seven original input columns. Do not manually one-hot encode them; the fitted preprocessor handles categories exactly as in IARA."),
        ("code", "example = data.loc[data['level'].eq('L7') & data['partition'].eq('interpolation')].iloc[[0]]\nmodel_input = example.loc[:, FEATURES]\nprediction = float(pipeline.predict(model_input)[0])\nrecorded_fare = float(example['actual_fare'].iloc[0])\nprint(model_input.to_dict(orient='records')[0])\nprint(f'IARA estimate: ₹{prediction:,.2f}')\nprint(f'Recorded held-out fare: ₹{recorded_fare:,.2f}')\nprint('These values are an archive example, not a current quote.')"),
        ("markdown", "## SHAP explanation\n\nThis uses the fitted forest with TreeExplainer and the same tree-path-dependent reference used by IARA. Contributions are in model-output rupees and sum to the forest prediction before display rounding."),
        ("code", "import numpy as np\nimport shap\n\npreprocessor = pipeline.named_steps['preprocessor']\nforest = pipeline.named_steps['regressor']\ntransformed = preprocessor.transform(model_input)\nif hasattr(transformed, 'toarray'):\n    transformed = transformed.toarray()\nexplainer = shap.TreeExplainer(forest, feature_perturbation='tree_path_dependent')\nraw_values = np.asarray(explainer.shap_values(transformed)).reshape(-1)\nbase = float(np.asarray(explainer.expected_value).item())\ngrouped = {}\nfor name, transformer, columns in preprocessor.transformers_:\n    chunk = raw_values[preprocessor.output_indices_[name]]\n    if name == 'cat':\n        widths = [len(categories) for categories in transformer.categories_]\n        for column, values in zip(columns, np.split(chunk, np.cumsum(widths)[:-1]), strict=True):\n            grouped[column] = float(values.sum())\n    else:\n        grouped.update(zip(columns, map(float, chunk), strict=True))\nprint('Transformed feature names:', preprocessor.get_feature_names_out().tolist())\nprint('SHAP reference fare:', base)\nprint('Original-feature contributions:', grouped)\nprint('SHAP reconstructed estimate:', base + sum(grouped.values()))\nprint('Pipeline prediction:', prediction)\nassert set(grouped) == set(FEATURES)\nassert np.isclose(base + sum(grouped.values()), prediction, rtol=0, atol=1e-5)"),
        ("markdown", "## Local surrogate (IARA's LIME-style method)\n\nIARA's existing LIME path is an empirical, deterministic local Ridge surrogate over valid catalog journeys; it does not depend on the separate `lime` package. The snippet below uses a deterministic sample of supported journeys from the included archive and predicts neighborhoods through the full saved pipeline. It is illustrative and may not match a server response if package versions or neighborhood contents differ."),
        ("code", "from sklearn.linear_model import Ridge\n\nnp.random.seed(1528)\npool = data.loc[data['level'].eq('L7') & data['partition'].eq('interpolation') & data['Days_left'].between(1, 40), FEATURES].drop_duplicates()\nsample = pool.sample(n=min(8192, len(pool)), random_state=1528)\nanchor = model_input.iloc[0]\ncolumns, distances, point = [], [], []\nfor feature in FEATURES:\n    values = sample[feature]\n    if feature in {'Days_left', 'Duration_in_hours'}:\n        scale = max(float(values.astype(float).std()), 1e-6)\n        encoded = (values.astype(float).to_numpy() - float(anchor[feature])) / scale\n        columns.append(encoded); distances.append(encoded ** 2); point.append(0.)\n    else:\n        equal = (values == anchor[feature]).to_numpy(dtype=float)\n        columns.append(equal); distances.append(1 - equal); point.append(1.)\ndistance = np.sum(distances, axis=0)\nindices = np.argsort(distance, kind='stable')[:512]\nx = np.column_stack(columns)[indices]\nweights = np.exp(-distance[indices] / 1.5)\ny = pipeline.predict(sample.iloc[indices].loc[:, FEATURES])\ntrain = np.arange(len(indices)) % 5 != 0\nlocal = Ridge(alpha=0.1).fit(x[train], y[train], sample_weight=weights[train])\nscore = local.score(x[~train], y[~train], sample_weight=weights[~train])\nlocal_estimate = float(local.predict([point])[0])\nprint('Local estimate:', local_estimate, 'model estimate:', prediction, 'difference:', local_estimate - prediction, 'weighted holdout R²:', score)"),
        ("markdown", "## Reproducibility checklist and responsible use\n\n- Confirm the downloaded files' SHA-256 values against `checksums.txt` in the ZIP.\n- Keep the exact feature names and order shown above.\n- Use compatible dependencies (scikit-learn 1.6.1, pandas 2.2.3, NumPy 2.2.6, SHAP 0.49.1).\n- The CSV is held-out interpolation data, not a training corpus. No fitting or accuracy claim is made here.\n- The archived fares are from a 2023 snapshot and do not represent current bookable offers. The model lacks supply, demand and live fare conditions.\n- Load the pickle only from a trusted IARA release."),
    ]
    result = []
    for kind, source in cells:
        cell = {"cell_type": kind, "metadata": {}}
        if kind == "code":
            cell.update(execution_count=None, outputs=[], source=source.splitlines(keepends=True))
        else:
            cell["source"] = source.splitlines(keepends=True)
        result.append(cell)
    return {"cells": result, "metadata": {"colab": {"provenance": []}, "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}, "language_info": {"name": "python", "version": "3.12"}}, "nbformat": 4, "nbformat_minor": 5}


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    model_path = OUTPUT / MODEL_NAME
    dataset_path = OUTPUT / DATASET_NAME
    notebook_path = OUTPUT / NOTEBOOK_NAME

    # This is the exact fitted object loaded by backend.research.model(); no fit() call occurs.
    pipeline = research.model()
    with model_path.open("wb") as stream:
        pickle.dump(pipeline, stream, protocol=5)
    rows = research.records("interpolation")
    rows = rows.loc[rows.level.eq("L7") & rows.partition.eq("interpolation")].copy()
    rows.to_csv(dataset_path, index=False, lineterminator="\n", float_format="%.17g")
    notebook_path.write_text(json.dumps(notebook(), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    with model_path.open("rb") as stream:
        roundtrip = pickle.load(stream)
    check = rows.loc[:20, research.FEATURES]
    expected = research.predict(check)
    actual = roundtrip.predict(check)
    if not (expected == actual).all():
        raise RuntimeError("Pickle round-trip predictions do not match the saved IARA pipeline.")

    specs = [
        ("model", MODEL_NAME, "application/vnd.python.pickle", "Saved Stage 3 L7 fitted pipeline; reserialized from the exact pipeline loaded by IARA without refitting.", "Stage 3 L7", None),
        ("dataset", DATASET_NAME, "text/csv; charset=utf-8", "Held-out L7 interpolation archive rows (1–40 days); not training data.", "Archive snapshot 2023-01-15", "2023-01-15"),
        ("notebook", NOTEBOOK_NAME, "application/x-ipynb+json", "Colab-compatible reproduction notebook for inference and existing-style SHAP/local-surrogate exploration.", "Artifact revision 1", None),
    ]
    manifest = {"version": VERSION, "features": research.FEATURES, "partition": "L7 interpolation held-out; 1–40 Days_left", "artifacts": []}
    for key, name, media, description, version, snapshot in specs:
        path = OUTPUT / name
        manifest["artifacts"].append({"key": key, "filename": name, "mediaType": media, "description": description, "version": version, "snapshotDate": snapshot, "sizeBytes": path.stat().st_size, "sha256": sha256(path)})
    readme = """# IARA Stage 3 L7 research artifacts\n\nThis package contains the existing fitted Stage 3 L7 pipeline serialized from the exact object loaded by IARA, a held-out interpolation export, and a Colab-compatible notebook. The model was not retrained. The included CSV is **not the training dataset**: the original training CSV and manifest-referenced fit_sample_ids.csv are not in the IARA runtime archive. The CSV is the L7 interpolation held-out partition from the 2023-01-15 research booking-date snapshot.\n\n## Use\n\nInstall compatible dependencies: Python 3.12, scikit-learn 1.6.1, pandas 2.2.3, NumPy 2.2.6, SHAP 0.49.1. Open the notebook in Google Colab and upload the `.pkl` and `.csv` files when prompted. The expected input order is `Class, Source, Destination, Days_left, Journey_day, Duration_in_hours, Airline`; the fitted pipeline includes categorical preprocessing, so pass original category strings.\n\n## Provenance and limitations\n\nSource dataset: Kaggle `yashdharme36/airfare-ml-predicting-flight-fares`, CC0: Public Domain, version 1 (updated 2023-03-16). The fitted artifact comes from IARA's `artifacts/iara-stage3-l7.zip` (SHA-256 `71e828a20ff24a3337d9b1a4ce2221de25187280b5ccc978bd5eef20bc52ba25`). This retrospective run has one booking-date snapshot and is not an independent external test. No current fare or future price is represented.\n\n## Security\n\nOnly load Python pickle files obtained from a trusted IARA release. Pickle loading can execute arbitrary code. Verify the SHA-256 values in `checksums.txt` before loading.\n"""
    (OUTPUT / "README.md").write_text(readme, encoding="utf-8")
    checksums = "".join(f"{sha256(OUTPUT / name)}  {arcname}\n" for (_, name, *_), arcname in zip(specs, (f"model/{MODEL_NAME}", f"dataset/{DATASET_NAME}", f"notebook/{NOTEBOOK_NAME}"), strict=True))
    (OUTPUT / "checksums.txt").write_text(checksums, encoding="ascii")
    (OUTPUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    zip_path = OUTPUT / ZIP_NAME
    entries = [
        (f"model/{MODEL_NAME}", model_path), (f"dataset/{DATASET_NAME}", dataset_path),
        (f"notebook/{NOTEBOOK_NAME}", notebook_path), ("README.md", OUTPUT / "README.md"),
        ("checksums.txt", OUTPUT / "checksums.txt"),
    ]
    with ZipFile(zip_path, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for arcname, source in entries:
            info = ZipInfo(arcname, (2026, 12, 1, 0, 0, 0))
            info.compress_type = ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, source.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    manifest["artifacts"].append({"key": "bundle", "filename": ZIP_NAME, "mediaType": "application/zip", "description": "ZIP with model, held-out CSV, notebook, README and checksums.", "version": VERSION, "snapshotDate": "2023-01-15", "sizeBytes": zip_path.stat().st_size, "sha256": sha256(zip_path)})
    (OUTPUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"artifacts": manifest["artifacts"], "rows": len(rows), "features": research.FEATURES, "predictionRowsCompared": len(check)}, indent=2))


if __name__ == "__main__":
    main()






