"""
FootPredict AI - FastAPI backend
================================

Real Python ML backend for the FootPredict AI platform. Serves the same
functionality the in-browser engine provides (data upload, statistics,
team analytics, leakage-free model training and prediction) using
pandas + scikit-learn on the full International Football Results dataset.

Run locally:
    cd backend
    python -m venv .venv && source .venv/bin/activate
    pip install -r ../requirements.txt
    uvicorn main:app --reload --port 8000

The frontend expects the API at http://localhost:8000 (override with
VITE_API_URL). Place results.csv in backend/data/ or upload it through
the Data Management page / POST /api/data/upload.
"""

import glob
import io
import os
from typing import Optional

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from preprocessing import load_and_clean, dataset_statistics
from features import build_features
from train import train_model as train_ml_model, ALGORITHMS
from predict import predict_match
from evaluation import evaluate_model, time_series_cv_scores

app = FastAPI(title="FootPredict AI API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DATA_DIR = os.path.join(os.path.dirname(__file__), "data")
MODELS_DIR = os.path.join(os.path.dirname(__file__), "models")
os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)

_matches_cache: Optional[pd.DataFrame] = None


def _dataset_path() -> Optional[str]:
    candidates = glob.glob(os.path.join(DATA_DIR, "*.csv"))
    return candidates[0] if candidates else None


def get_matches() -> pd.DataFrame:
    """Load and cache the cleaned dataset."""
    global _matches_cache
    if _matches_cache is None:
        path = _dataset_path()
        if path is None:
            raise HTTPException(
                status_code=404,
                detail=(
                    "No dataset found. Upload results.csv via POST /api/data/upload "
                    "or place it in backend/data/."
                ),
            )
        _matches_cache = load_and_clean(path)
    return _matches_cache


class TrainRequest(BaseModel):
    algorithm: str = Field(default="random_forest")
    test_fraction: float = Field(default=0.2, ge=0.1, le=0.4)
    hyperparams: dict = Field(default_factory=dict)


class PredictRequest(BaseModel):
    home_team: str
    away_team: str
    tournament: str = "Friendly"
    date: str
    neutral: bool = False
    algorithm: str = Field(default="random_forest")


@app.get("/api/health")
def health() -> dict:
    path = _dataset_path()
    return {
        "status": "ok",
        "dataset_loaded": path is not None,
        "dataset_file": os.path.basename(path) if path else None,
        "models_dir": MODELS_DIR,
    }


@app.post("/api/data/upload")
async def upload_data(file: UploadFile = File(...)) -> dict:
    """Upload and validate a results.csv file."""
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are accepted.")
    contents = await file.read()
    try:
        df_raw = pd.read_csv(io.BytesIO(contents))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=f"Could not parse CSV: {exc}") from exc

    df, report = load_and_clean(io.BytesIO(contents), return_report=True)
    if df is None or df.empty:
        raise HTTPException(
            status_code=400,
            detail=f"No valid rows after cleaning. Report: {report}",
        )

    out_path = os.path.join(DATA_DIR, "results.csv")
    df.to_csv(out_path, index=False)
    global _matches_cache
    _matches_cache = df
    return {"status": "ok", "rows_stored": int(len(df)), "quality_report": report}


@app.get("/api/data/statistics")
def data_statistics() -> dict:
    df = get_matches()
    return dataset_statistics(df)


@app.get("/api/matches")
def list_matches(
    team: Optional[str] = None,
    tournament: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    result: Optional[str] = None,
    limit: int = 100,
    offset: int = 0,
) -> dict:
    df = get_matches()
    if team:
        df = df[(df["home_team"] == team) | (df["away_team"] == team)]
    if tournament:
        df = df[df["tournament"] == tournament]
    if date_from:
        df = df[df["date"] >= date_from]
    if date_to:
        df = df[df["date"] <= date_to]
    if result in ("H", "D", "A"):
        df = df[df["result"] == result]
    total = int(len(df))
    page = df.sort_values("date", ascending=False).iloc[offset : offset + limit]
    return {
        "total": total,
        "matches": page.to_dict(orient="records"),
    }


@app.get("/api/teams")
def list_teams() -> dict:
    df = get_matches()
    teams = sorted(set(df["home_team"]) | set(df["away_team"]))
    return {"teams": teams}


@app.get("/api/teams/{team_name}/statistics")
def team_statistics(team_name: str) -> dict:
    df = get_matches()
    games = df[(df["home_team"] == team_name) | (df["away_team"] == team_name)]
    if games.empty:
        raise HTTPException(status_code=404, detail=f"Team '{team_name}' not found.")
    is_home = games["home_team"] == team_name
    gf = np.where(is_home, games["home_score"], games["away_score"])
    ga = np.where(is_home, games["away_score"], games["home_score"])
    wins = int((gf > ga).sum())
    draws = int((gf == ga).sum())
    losses = int((gf < ga).sum())
    return {
        "team": team_name,
        "matches": int(len(games)),
        "wins": wins,
        "draws": draws,
        "losses": losses,
        "win_rate": wins / len(games),
        "goals_for": int(gf.sum()),
        "goals_against": int(ga.sum()),
        "goals_per_match": float(gf.mean()),
        "avg_goals_conceded": float(ga.mean()),
    }


@app.post("/api/models/train")
def api_train(request: TrainRequest) -> dict:
    """Train the selected algorithm with a chronological split and persist it."""
    df = get_matches()
    if request.algorithm not in ALGORITHMS:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown algorithm. Choose one of: {list(ALGORITHMS)}",
        )
    dataset = build_features(df)
    if len(dataset.X) < 200:
        raise HTTPException(status_code=400, detail="Not enough matches to train (need >= 200).")

    model, meta = train_ml_model(dataset, request.algorithm, request.hyperparams, request.test_fraction)
    metrics = evaluate_model(model, dataset, meta["test_slice"])
    metrics["cv_scores"] = time_series_cv_scores(dataset, request.algorithm, request.hyperparams)

    model_path = os.path.join(MODELS_DIR, f"{request.algorithm}.joblib")
    joblib.dump({"model": model, "meta": meta}, model_path)

    return {"status": "ok", "algorithm": request.algorithm, "metrics": metrics, "meta": meta}


@app.get("/api/models/evaluation")
def models_evaluation() -> dict:
    """Return evaluation metrics of every persisted model (without retraining)."""
    results = []
    for path in sorted(glob.glob(os.path.join(MODELS_DIR, "*.joblib"))):
        bundle = joblib.load(path)
        results.append(
            {
                "algorithm": os.path.basename(path).replace(".joblib", ""),
                "metrics": bundle["meta"].get("metrics", {}),
                "trained_at": bundle["meta"].get("trained_at"),
                "train_size": bundle["meta"].get("train_size"),
                "test_size": bundle["meta"].get("test_size"),
            }
        )
    return {"models": results}


@app.post("/api/predict")
def api_predict(request: PredictRequest) -> dict:
    """Predict match outcome probabilities using a persisted, trained model."""
    df = get_matches()
    model_path = os.path.join(MODELS_DIR, f"{request.algorithm}.joblib")
    if not os.path.exists(model_path):
        raise HTTPException(
            status_code=400,
            detail=f"No trained model for '{request.algorithm}'. Train one via POST /api/models/train first.",
        )
    bundle = joblib.load(model_path)
    try:
        return predict_match(df, bundle, request.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
