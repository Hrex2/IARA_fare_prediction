# IARA Stage 3 L7 research artifacts

This package contains the existing fitted Stage 3 L7 pipeline serialized from the exact object loaded by IARA, a held-out interpolation export, and a Colab-compatible notebook. The model was not retrained. The included CSV is **not the training dataset**: the original training CSV and manifest-referenced fit_sample_ids.csv are not in the IARA runtime archive. The CSV is the L7 interpolation held-out partition from the 2023-01-15 research booking-date snapshot.

## Use

Install compatible dependencies: Python 3.12, scikit-learn 1.6.1, pandas 2.2.3, NumPy 2.2.6, SHAP 0.49.1. Open the notebook in Google Colab and upload the `.pkl` and `.csv` files when prompted. The expected input order is `Class, Source, Destination, Days_left, Journey_day, Duration_in_hours, Airline`; the fitted pipeline includes categorical preprocessing, so pass original category strings.

## Provenance and limitations

Source dataset: Kaggle `yashdharme36/airfare-ml-predicting-flight-fares`, CC0: Public Domain, version 1 (updated 2023-03-16). The fitted artifact comes from IARA's `artifacts/iara-stage3-l7.zip` (SHA-256 `71e828a20ff24a3337d9b1a4ce2221de25187280b5ccc978bd5eef20bc52ba25`). This retrospective run has one booking-date snapshot and is not an independent external test. No current fare or future price is represented.

## Security

Only load Python pickle files obtained from a trusted IARA release. Pickle loading can execute arbitrary code. Verify the SHA-256 values in `checksums.txt` before loading.
