"""Train five baseline classifiers using a stratified 80/20 train/test split.

Run from the project root:
    python -m backend.train_models
The held-out 20% is used only for evaluation; the saved models are fitted on the
80% training split so reported metrics remain honest and reproducible.
"""
from __future__ import annotations
import json
from pathlib import Path
import pandas as pd
import joblib
from sklearn.ensemble import ExtraTreesClassifier, GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "faultvision_labeled_dataset.csv"
MODEL_DIR = BASE_DIR / "models"
FEATURES = ["Temperature (°C)", "Vibration (mm/s)", "Pressure (bar)"]
TARGET = "Fault Label"


def main() -> None:
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Labeled dataset not found: {DATA_PATH}")
    df = pd.read_csv(DATA_PATH)
    missing = [column for column in FEATURES + [TARGET] if column not in df.columns]
    if missing:
        raise ValueError(f"Dataset is missing required columns: {', '.join(missing)}")
    X = df[FEATURES].apply(pd.to_numeric, errors="coerce")
    y = pd.to_numeric(df[TARGET], errors="raise").astype(int)
    X = X.fillna(X.median(numeric_only=True))
    if y.nunique() < 2:
        raise ValueError("At least two label classes are required for model training.")
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )
    models = {
        "random_forest": RandomForestClassifier(n_estimators=300, class_weight="balanced", random_state=42, min_samples_leaf=2),
        "extra_trees": ExtraTreesClassifier(n_estimators=300, class_weight="balanced", random_state=42, min_samples_leaf=2),
        "gradient_boosting": GradientBoostingClassifier(n_estimators=120, learning_rate=0.05, max_depth=2, random_state=42),
        "support_vector_machine": Pipeline([("scaler", StandardScaler()), ("classifier", SVC(C=1.0, kernel="rbf", class_weight="balanced", probability=True, random_state=42))]),
        "logistic_regression": Pipeline([("scaler", StandardScaler()), ("classifier", LogisticRegression(max_iter=2000, class_weight="balanced", random_state=42))]),
    }
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    metrics = {
        "project": "FaultVision AI", "dataset_file": DATA_PATH.name, "dataset_rows": int(len(df)),
        "features": FEATURES, "target": TARGET,
        "class_counts": {str(int(k)): int(v) for k, v in y.value_counts().sort_index().items()},
        "split": {"method": "stratified train_test_split", "train_percent": 80, "test_percent": 20,
                  "random_state": 42, "train_rows": int(len(X_train)), "test_rows": int(len(X_test))},
        "notes": [
            "Labels are retained as numeric classes 0, 1, and 2 because the source dataset does not define their real-world meanings.",
            "RMS Vibration and Mean Temp were excluded because they are constant/derived columns in this dataset and could leak information.",
            "Dataset is small and the sensor features have weak class separation; metrics are a baseline, not a guarantee of real-world fault detection.",
        ], "models": {}
    }
    for name, model in models.items():
        model.fit(X_train, y_train)
        predicted = model.predict(X_test)
        joblib.dump({"model": model, "features": FEATURES, "target": TARGET,
                     "classes": [int(c) for c in getattr(model, "classes_", y.unique())]}, MODEL_DIR / f"{name}.joblib")
        metrics["models"][name] = {
            "accuracy": round(float(accuracy_score(y_test, predicted)), 4),
            "balanced_accuracy": round(float(balanced_accuracy_score(y_test, predicted)), 4),
            "macro_f1": round(float(f1_score(y_test, predicted, average="macro", zero_division=0)), 4),
            "weighted_f1": round(float(f1_score(y_test, predicted, average="weighted", zero_division=0)), 4),
            "classification_report": classification_report(y_test, predicted, output_dict=True, zero_division=0),
            "confusion_matrix": confusion_matrix(y_test, predicted, labels=sorted(y.unique())).tolist(),
        }
    metrics["best_by_macro_f1"] = max(metrics["models"], key=lambda name: metrics["models"][name]["macro_f1"])
    (MODEL_DIR / "training_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(f"Dataset rows: {len(df)} | train: {len(X_train)} (80%) | test: {len(X_test)} (20%)")
    for name, result in metrics["models"].items():
        print(f"{name}: accuracy={result['accuracy']:.3f}, balanced_accuracy={result['balanced_accuracy']:.3f}, macro_f1={result['macro_f1']:.3f}")
    print(f"Best by macro-F1 on held-out test set: {metrics['best_by_macro_f1']}")

if __name__ == "__main__":
    main()
