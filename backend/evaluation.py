"""Evaluation metrics for chronological test sets."""

from sklearn.metrics import (
    accuracy_score, classification_report, confusion_matrix, f1_score,
    precision_score, recall_score,
)

CLASS_ORDER = ["H", "D", "A"]


def evaluate_model(model, dataset, test_slice) -> dict:
    X_test = dataset.X[test_slice]
    y_test = dataset.y[test_slice]
    pred = model.predict(X_test)
    proba = model.predict_proba(X_test)

    # log loss on the true class
    import numpy as np
    from sklearn.metrics import log_loss

    cm = confusion_matrix(y_test, pred, labels=CLASS_ORDER)
    report = classification_report(y_test, pred, labels=CLASS_ORDER, output_dict=True)

    feature_importance = None
    est = model.named_steps.get("model")
    if hasattr(est, "feature_importances_"):
        feature_importance = sorted(
            zip(dataset.feature_names, est.feature_importances_.tolist()),
            key=lambda kv: kv[1], reverse=True,
        )
    elif hasattr(est, "coef_"):
        import numpy as np
        imp = np.abs(est.coef_).mean(axis=0)
        feature_importance = sorted(zip(dataset.feature_names, imp.tolist()), key=lambda kv: kv[1], reverse=True)

    return {
        "accuracy": float(accuracy_score(y_test, pred)),
        "precision_macro": float(precision_score(y_test, pred, average="macro", zero_division=0)),
        "recall_macro": float(recall_score(y_test, pred, average="macro", zero_division=0)),
        "f1_macro": float(f1_score(y_test, pred, average="macro", zero_division=0)),
        "log_loss": float(log_loss(y_test, proba, labels=CLASS_ORDER)),
        "confusion_matrix": cm.tolist(),
        "classification_report": report,
        "feature_importance": feature_importance,
        "classes": CLASS_ORDER,
    }


def time_series_cv_scores(dataset, algorithm: str, hyperparams: dict, n_splits: int = 3) -> list:
    """Expanding-window cross-validation (TimeSeriesSplit style)."""
    from sklearn.model_selection import TimeSeriesSplit
    from sklearn.base import clone

    X, y = dataset.X, dataset.y
    tscv = TimeSeriesSplit(n_splits=n_splits)
    scores = []
    for fold, (tr, te) in enumerate(tscv.split(X), start=1):
        m = clone(clone(_pipeline_for(algorithm)))
        m.fit(X[tr], y[tr])
        acc = float((m.predict(X[te]) == y[te]).mean())
        scores.append({"fold": fold, "accuracy": acc, "train_size": int(len(tr)), "test_size": int(len(te))})
    return scores


def _pipeline_for(algorithm: str):
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import StandardScaler

    spec = ALGORITHMS[algorithm]
    est = clone(spec["estimator"])
    steps = [("scaler", StandardScaler()), ("model", est)] if spec["scale"] else [("model", est)]
    return Pipeline(steps)
