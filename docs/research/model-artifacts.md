# IARA downloadable research artifacts

## Published resources

The Explain my fare page exposes four allowlisted downloads through `GET /api/research/artifacts` and `GET /api/research/artifacts/{key}` (`model`, `dataset`, `notebook`, `bundle`). Downloads are built ahead of time and served as files; requests never train, serialize or export a model. The route accepts only those fixed keys and filenames.

- **Model:** `IARA_Stage3_L7_Random_Forest.pkl`, a one-time pickle serialization of the exact fitted pipeline object loaded by `backend.research.model()` from `artifacts/iara-stage3-l7.zip`. No fitting occurs. A parity test compares predictions to the original runtime pipeline. Its ordered raw input columns are `Class`, `Source`, `Destination`, `Days_left`, `Journey_day`, `Duration_in_hours`, `Airline`. The fitted categorical encoder and all other preprocessing are included in the pipeline. Use Python 3.12 and scikit-learn 1.6.1.
- **Dataset:** `IARA_L7_heldout_interpolation.csv`, the `L7_interpolation.csv.gz` held-out evaluation partition exported from the same archive. It contains 35,227 records from the 2023-01-15 booking-date archive, with `Days_left` 1–40. This is **not the training dataset**. The run manifest says the forest fit used an 80,000-row training sample and references `fit_sample_ids.csv`, but neither the raw training CSV nor those row IDs is present in the runtime bundle. We do not claim the held-out CSV reproduces training.
- **Notebook:** `IARA_Fare_Prediction_Reproducibility.ipynb`, a Colab-compatible inference, SHAP, and existing-style empirical local surrogate demonstration.
- **ZIP:** `IARA_Research_Artifacts.zip`, containing only model, held-out CSV, notebook, README, and checksums.

## Provenance and limitations

The archive manifest identifies Kaggle dataset [`yashdharme36/airfare-ml-predicting-flight-fares`](https://www.kaggle.com/datasets/yashdharme36/airfare-ml-predicting-flight-fares), dataset version 1, with CC0: Public Domain metadata. Kaggle's public dataset API reports an update date of 2023-03-16 and describes the source as fares collected from EaseMyTrip. The included evaluation archive and model are IARA's processed research artifacts; they are not the raw Kaggle download. The held-out evaluation data is retrospective, based on a single booking-date snapshot, and is not a current quote or independent external test. The model does not incorporate current inventory, demand, taxes or live fare conditions.

The originating archive is `artifacts/iara-stage3-l7.zip` (SHA-256 `71e828a20ff24a3337d9b1a4ce2221de25187280b5ccc978bd5eef20bc52ba25`). Its manifest records scikit-learn 1.6.1. The downloaded pickle is verified against that saved pipeline with exact prediction equality on the checked sample. Pickle is Python-specific and may execute code during loading. **Only load a pickle from a trusted IARA release.** Verify checksums before use.

## Notebook and dependencies

The notebook installs compatible versions of scikit-learn 1.6.1, pandas 2.2.3, NumPy 2.2.6, joblib 1.4.2, and SHAP 0.49.1, then prompts for the model and CSV upload. It uses the exact fitted preprocessing for inference. SHAP uses `TreeExplainer` with `tree_path_dependent` feature dependence, as in IARA. Its local Ridge surrogate mirrors the current deterministic empirical-neighborhood implementation in broad method (valid archive journeys, seed 1528, full-pipeline predictions); it is an illustrative computation, not a promise of identical server output across environments.

To execute the notebook locally from a fresh Python 3.12 environment:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install joblib==1.4.2
```

Open the `.ipynb` in Jupyter or upload it to Google Colab, then upload the `.pkl` and `.csv` artifacts in the notebook's upload step. Colab itself is not invoked by this project.

## Integrity and artifact updates

The API metadata includes file size and SHA-256. The ZIP's `checksums.txt` covers the three standalone resources. Rebuild the curated artifacts only from the saved run bundle:

```powershell
.\.venv\Scripts\python.exe scripts\build_public_artifacts.py
```

The builder loads `backend.research.model()` and does not call `fit`; it exports the L7 interpolation partition only, validates prediction parity, refreshes checksums and creates the ZIP. Review provenance, licensing, schema, and checksums before publishing any replacement run. Do not add raw training data unless its exact source, permission and privacy have been independently established.
