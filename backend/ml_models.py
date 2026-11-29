"""Loads the five trained FaultVision baseline classifiers and exposes predictions."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent
MODEL_DIR = BASE_DIR / "models"
MODEL_NAMES = (
    "random_forest",
    "extra_trees",
    "gradient_boosting",
    "support_vector_machine",
    "logistic_regression",
)


def get_training_metrics() -> dict[str, Any]:
    metrics_path = MODEL_DIR / "training_metrics.json"
    if not metrics_path.exists():
        raise FileNotFoundError("Training metrics not found. Run `python -m backend.train_models` from the project root.")
    return json.loads(metrics_path.read_text(encoding="utf-8"))


def predict_with_all_models(values: dict[str, float]) -> dict[str, Any]:
    rows: dict[str, dict[str, Any]] = {}
    votes: list[int] = []
    confidence_by_class: dict[int, list[float]] = {}
    for name in MODEL_NAMES:
        model_path = MODEL_DIR / f"{name}.joblib"
        if not model_path.exists():
            raise FileNotFoundError(f"Trained model missing: {model_path.name}")
        artifact = joblib.load(model_path)
        model = artifact["model"]
        features = artifact["features"]
        frame = pd.DataFrame([[values[feature] for feature in features]], columns=features)
        predicted = int(model.predict(frame)[0])
        probabilities = model.predict_proba(frame)[0] if hasattr(model, "predict_proba") else []
        classes = list(getattr(model, "classes_", artifact.get("classes", [])))
        confidence = float(max(probabilities) * 100) if len(probabilities) else None
        rows[name] = {
            "predicted_class": predicted,
            "model_confidence_percent": round(confidence, 2) if confidence is not None else None,
        }
        votes.append(predicted)
        if confidence is not None:
            confidence_by_class.setdefault(predicted, []).append(confidence)

    vote_counts = {label: votes.count(label) for label in set(votes)}
    max_votes = max(vote_counts.values())
    tied = [label for label, count in vote_counts.items() if count == max_votes]
    if len(tied) == 1:
        ensemble = tied[0]
    else:
        # Deterministic tie-break: choose the class with the highest mean confidence
        # among models that voted for that class. This is a model score, not calibrated risk.
        ensemble = max(tied, key=lambda label: sum(confidence_by_class.get(label, [0])) / max(1, len(confidence_by_class.get(label, []))))
    return {
        "models": rows,
        "majority_vote_class": int(ensemble),
        "votes_for_majority": int(vote_counts[ensemble]),
        "total_models": len(MODEL_NAMES),
        "label_note": "The supplied dataset does not define what class labels 0, 1, and 2 mean; they are returned unchanged.",
        "reliability_note": "These are baseline model outputs trained on the included labeled dataset. Model confidence is not a calibrated probability of machine safety or failure.",
    }
