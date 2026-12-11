"""Model training with scikit-learn pipelines and chronological splits."""

from datetime import datetime, timezone
from typing import Optional

from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier

ALGORITHMS = {
    "logistic_regression": {
        "estimator": LogisticRegression(max_iter=1000, C=1.0),
        "grid": {"C": [0.01, 0.1, 0.5, 1.0, 5.0]},
        "scale": True,
    },
    "decision_tree": {
        "estimator": DecisionTreeClassifier(random_state=42),
        "grid": {"max_depth": [3, 5, 7, 10], "min_samples_leaf": [10, 30, 60]},
        "scale": False,
    },
    "random_forest": {
        "estimator": RandomForestClassifier(random_state=42, n_jobs=-1),
        "grid": {"n_estimators": [100, 200], "max_depth": [6, 10, None], "min_samples_leaf": [5, 20]},
        "scale": False,
    },
    "gradient_boosting": {
        "estimator": GradientBoostingClassifier(random_state=42),
        "grid": {"n_estimators": [100, 200], "learning_rate": [0.05, 0.1], "max_depth": [2, 3]},
        "scale": False,
    },
}


def train_model(dataset, algorithm: str, hyperparams: Optional[dict] = None, test_fraction: float = 0.2):
    """Fit the selected algorithm on the chronological training slice.

    Hyperparameters supplied by the caller override defaults; otherwise a small
    RandomizedSearchCV over the built-in grid runs with TimeSeriesSplit CV.
    """
    from sklearn.model_selection import RandomizedSearchCV, TimeSeriesSplit

    spec = ALGORITHMS[algorithm]
    hyperparams = dict(hyperparams or {})

    if hyperparams:
        est = spec["estimator"]
        est.set_params(**hyperparams)
        steps = [("scaler", StandardScaler()), ("model", est)] if spec["scale"] else [("model", est)]
        pipeline = Pipeline(steps)
    else:
        steps = [("scaler", StandardScaler()), ("model", spec["estimator"])] if spec["scale"] else [("model", spec["estimator"])]
        base = Pipeline(steps)
        search = RandomizedSearchCV(
            base, spec["grid"], n_iter=6, cv=TimeSeriesSplit(n_splits=3),
            scoring="f1_macro", random_state=42, n_jobs=-1,
        )
        X_train = dataset.X[dataset.train_slice]
        y_train = dataset.y[dataset.train_slice]
        search.fit(X_train, y_train)
        pipeline = search.best_estimator_
        hyperparams = {k.replace("model__", ""): v for k, v in search.best_params_.items()}

    X_train = dataset.X[dataset.train_slice]
    y_train = dataset.y[dataset.train_slice]
    pipeline.fit(X_train, y_train)

    meta = {
        "algorithm": algorithm,
        "hyperparams": hyperparams,
        "train_size": int(len(y_train)),
        "test_size": int(dataset.test_slice.stop - dataset.test_slice.start),
        "train_start": dataset.dates[0],
        "train_end": dataset.dates[dataset.train_slice.stop - 1],
        "test_start": dataset.dates[dataset.test_slice.start],
        "test_end": dataset.dates[-1],
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }
    return pipeline, meta
