"""Leakage-free historical feature engineering.

For every match, all features describe each team's state strictly BEFORE the
match (chronological processing with an explicit shift: a match's own score is
appended to team histories only after its feature row is produced).
"""

from typing import List

import numpy as np
import pandas as pd

FEATURE_NAMES = [
    "home_last5_wins", "home_last5_draws", "home_last5_losses",
    "away_last5_wins", "away_last5_draws", "away_last5_losses",
    "home_avg_scored", "home_avg_conceded", "away_avg_scored", "away_avg_conceded",
    "home_win_rate", "away_win_rate",
    "neutral", "tournament_category",
]


def tournament_category(tournament: str) -> int:
    t = str(tournament).lower()
    if "world cup" in t:
        return 1
    if "qualification" in t:
        return 2
    if any(k in t for k in ("euro", "copa america", "africa cup", "asian cup", "gold cup", "nation")):
        return 3
    if "friendly" in t:
        return 4
    return 0


def build_features(df: pd.DataFrame, test_fraction: float = 0.2):
    """Build the chronological feature matrix and labels.

    Returns an object with X (list of feature vectors), y (H/D/A labels),
    dates and a chronological train/test split. The test set is always the
    most recent slice of the timeline.
    """
    from types import SimpleNamespace

    history: dict = {}

    def hist(team):
        return history.setdefault(team, [])

    X: List[List[float]] = []
    y: List[str] = []
    dates: List[str] = []
    pairs: List[tuple] = []

    for row in df.sort_values("date").itertuples(index=False):
        feats = []
        for team, gf, ga in ((row.home_team, row.home_score, row.away_score),
                             (row.away_team, row.away_score, row.home_score)):
            h = hist(team)
            last5 = h[-5:]
            w = sum(1 for e in last5 if e[2] == "W")
            d = sum(1 for e in last5 if e[2] == "D")
            l = sum(1 for e in last5 if e[2] == "L")
            avg_s = float(np.mean([e[0] for e in last5])) if last5 else 0.0
            avg_c = float(np.mean([e[1] for e in last5])) if last5 else 0.0
            win_rate = (sum(1 for e in h if e[2] == "W") / len(h) * 100) if h else 0.0
            feats.extend([w, d, l, avg_s, avg_c, win_rate])
        feats.append(1.0 if row.neutral else 0.0)
        feats.append(tournament_category(row.tournament))

        X.append(feats)
        y.append(row.result)
        dates.append(row.date)
        pairs.append((row.home_team, row.away_team))

        # Shift: update histories AFTER computing this match's features.
        hist(row.home_team).append((row.home_score, row.away_score,
                                    "W" if row.result == "H" else "D" if row.result == "D" else "L"))
        hist(row.away_team).append((row.away_score, row.home_score,
                                    "W" if row.result == "A" else "D" if row.result == "D" else "L"))

    split = int(len(X) * (1 - test_fraction))
    return SimpleNamespace(
        X=np.asarray(X, dtype=float),
        y=np.asarray(y),
        dates=dates,
        pairs=pairs,
        train_slice=slice(0, split),
        test_slice=slice(split, len(X)),
        feature_names=FEATURE_NAMES,
    )
