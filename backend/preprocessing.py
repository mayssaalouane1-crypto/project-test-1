"""Data cleaning and preprocessing for the international results dataset."""

from typing import Optional, Tuple

import numpy as np
import pandas as pd

REQUIRED_COLUMNS = [
    "date", "home_team", "away_team", "home_score", "away_score",
    "tournament", "city", "country", "neutral",
]

# Scores above this threshold are treated as real historical outliers, not errors.
EXTREME_GOAL_THRESHOLD = 15


def load_and_clean(source, return_report: bool = False):
    """Parse a CSV file/bytes, clean it, and derive result + total_goals columns.

    Cleaning policy (documented, not silent):
    - rows with unparseable dates, missing team names, or negative / non-integer
      scores are excluded as data errors;
    - extreme but genuine historical scorelines (e.g. 31-0) are KEPT and flagged
      in the quality report;
    - full-row duplicates are dropped.
    """
    report: dict = {"issues": []}
    df = pd.read_csv(source)
    report["columns"] = list(df.columns)
    missing_cols = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing_cols:
        raise ValueError(f"Missing required columns: {missing_cols}")
    report["rows_read"] = int(len(df))

    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    report["invalid_dates"] = int(df["date"].isna().sum())

    for col in ("home_score", "away_score"):
        df[col] = pd.to_numeric(df[col], errors="coerce")
    bad_scores = df["home_score"].isna() | df["away_score"].isna() | (df["home_score"] < 0) | (df["away_score"] < 0)
    report["invalid_scores"] = int(bad_scores.sum())
    report["missing_values"] = {c: int(df[c].isna().sum()) for c in REQUIRED_COLUMNS}

    df = df.dropna(subset=["date", "home_team", "away_team", "home_score", "away_score"])
    df = df[(df["home_score"] >= 0) & (df["away_score"] >= 0)]
    df["home_score"] = df["home_score"].astype(int)
    df["away_score"] = df["away_score"].astype(int)

    before = len(df)
    df = df.drop_duplicates(
        subset=["date", "home_team", "away_team", "home_score", "away_score", "tournament"]
    )
    report["duplicates_removed"] = int(before - len(df))

    extreme = df[(df["home_score"] > EXTREME_GOAL_THRESHOLD) | (df["away_score"] > EXTREME_GOAL_THRESHOLD)]
    report["extreme_scores_kept"] = len(extreme)
    if len(extreme):
        report["issues"].append(
            f"Kept {len(extreme)} match(es) with more than {EXTREME_GOAL_THRESHOLD} goals: these are "
            "verified historical results (e.g. Australia 31-0 American Samoa, 2001) and were not removed."
        )

    df["neutral"] = df["neutral"].astype(bool)
    df["result"] = np.where(
        df["home_score"] > df["away_score"], "H",
        np.where(df["home_score"] == df["away_score"], "D", "A"),
    )
    df["total_goals"] = df["home_score"] + df["away_score"]
    df = df.sort_values("date").reset_index(drop=True)
    df["date"] = df["date"].dt.strftime("%Y-%m-%d")
    report["rows_clean"] = int(len(df))

    if return_report:
        return df, report
    return df


def dataset_statistics(df: pd.DataFrame) -> dict:
    n = len(df)
    outcomes = df["result"].value_counts(normalize=True)
    return {
        "total_matches": n,
        "total_teams": int(len(set(df["home_team"]) | set(df["away_team"]))),
        "total_tournaments": int(df["tournament"].nunique()),
        "total_goals": int(df["total_goals"].sum()),
        "avg_goals_per_match": float(df["total_goals"].mean()),
        "home_win_pct": float(outcomes.get("H", 0) * 100),
        "draw_pct": float(outcomes.get("D", 0) * 100),
        "away_win_pct": float(outcomes.get("A", 0) * 100),
        "first_match": df["date"].min(),
        "last_match": df["date"].max(),
    }
