"""Allowlisted, read-only downloads for the published research artifacts."""
import hashlib
import json
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

router = APIRouter(prefix="/api/research/artifacts", tags=["research artifacts"])
ROOT = Path(__file__).resolve().parents[1]
ARTIFACT_DIR = ROOT / "artifacts" / "public"
MANIFEST_PATH = ARTIFACT_DIR / "manifest.json"
ALLOWED = {"model", "dataset", "notebook", "bundle"}


def _manifest():
    try:
        data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        entries = data["artifacts"]
        if not isinstance(entries, list):
            raise ValueError("Invalid artifact manifest")
        return data, {entry["key"]: entry for entry in entries if entry.get("key") in ALLOWED}
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(503, "Research artifacts are temporarily unavailable.") from error


@router.get("")
def list_artifacts():
    manifest, entries = _manifest()
    if set(entries) != ALLOWED:
        raise HTTPException(503, "Research artifacts are temporarily unavailable.")
    return {"version": manifest["version"], "features": manifest["features"],
            "partition": manifest["partition"], "artifacts": [entries[key] for key in ("model", "dataset", "notebook", "bundle")]}


@router.get("/{key}")
def download_artifact(key: str):
    if key not in ALLOWED:
        raise HTTPException(404, "Research artifact not found.")
    _, entries = _manifest()
    entry = entries.get(key)
    if not entry:
        raise HTTPException(503, "Research artifacts are temporarily unavailable.")
    filename = entry.get("filename", "")
    # A closed set of safe names prevents path traversal even if metadata is malformed.
    expected = {
        "model": "IARA_Stage3_L7_Random_Forest.pkl",
        "dataset": "IARA_L7_heldout_interpolation.csv",
        "notebook": "IARA_Fare_Prediction_Reproducibility.ipynb",
        "bundle": "IARA_Research_Artifacts.zip",
    }[key]
    path = (ARTIFACT_DIR / expected).resolve()
    if filename != expected or path.parent != ARTIFACT_DIR.resolve() or not path.is_file():
        raise HTTPException(503, "Research artifact is temporarily unavailable.")
    if path.stat().st_size != entry.get("sizeBytes"):
        raise HTTPException(503, "Research artifact failed its integrity check.")
    return FileResponse(path, media_type=entry["mediaType"], filename=expected,
                        headers={"X-Content-SHA256": entry["sha256"], "X-Artifact-Version": "stage3-l7-revision1"})


