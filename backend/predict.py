"""Single-match prediction using a persisted trained model."""

from features import build_features, tournament_category


def predict_match(df, bundle, request: dict) -> dict:
    """Return outcome probabilities for one upcoming match.

    Team form features are computed only from matches strictly before the
    requested date; the model is never shown the match's own score.
    """
    from datetime import datetime

    date = request["date"]
    home, away = request["home_team"], request["away_team"]
    if home == away:
        raise ValueError("Home and away teams must differ.")

    try:
        datetime.fromisoformat(date)
    except ValueError as exc:
        raise ValueError(f"Invalid date: {date}") from exc

    prior = df[df["date"] < date]
    if len(prior) < 200:
        raise ValueError(
            f"Only {len(prior)} matches exist before {date}; at least 200 are required."
        )

    model = bundle["model"]

    # Feature vector for the requested fixture, using only matches strictly before `date`.
    feats = _features_for_fixture(prior, home, away, request["tournament"], date, request["neutral"])

    X = [feats]
    proba = model.predict_proba(X)[0]
    classes = list(model.classes_)
    probs = {c: float(p) for c, p in zip(classes, proba)}
    for c in ("H", "D", "A"):
        probs.setdefault(c, 0.0)
    predicted = max(probs, key=probs.get)

    return {
        "home_team": home,
        "away_team": away,
        "date": date,
        "tournament": request["tournament"],
        "neutral": request["neutral"],
        "probabilities": probs,
        "predicted": predicted,
        "features_used": dict(zip(
            [
                "home_last5_wins", "home_last5_draws", "home_last5_losses",
                "away_last5_wins", "away_last5_draws", "away_last5_losses",
                "home_avg_scored", "home_avg_conceded", "away_avg_scored", "away_avg_conceded",
                "home_win_rate", "away_win_rate", "neutral", "tournament_category",
            ],
            feats,
        )),
    }


def _features_for_fixture(prior, home, away, tournament, date, neutral):
    import numpy as np

    def side(team):
        g = prior[(prior["home_team"] == team) | (prior["away_team"] == team)]
        gf = np.where(g["home_team"] == team, g["home_score"], g["away_score"])
        ga = np.where(g["home_team"] == team, g["away_score"], g["home_score"])
        last5_gf, last5_ga = gf.tail(5), ga.tail(5)
        wins5 = int((last5_gf > last5_ga).sum())
        draws5 = int((last5_gf == last5_ga).sum())
        losses5 = int((last5_gf < last5_ga).sum())
        win_rate = float((gf > ga).mean() * 100) if len(gf) else 0.0
        avg_s = float(last5_gf.mean()) if len(last5_gf) else 0.0
        avg_c = float(last5_ga.mean()) if len(last5_ga) else 0.0
        return [wins5, draws5, losses5, avg_s, avg_c, win_rate]

    return side(home) + side(away) + [
        1.0 if neutral else 0.0,
        float(tournament_category(tournament)),
    ]
