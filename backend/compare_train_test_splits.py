"""Run 15 ML experiments (5 classifiers x 3 train/test splits).

From project root:
    python -m backend.compare_train_test_splits

Outputs are written to reports/ml_split_comparison/:
    comparison_results.csv
    comparison_report.xlsx
    accuracy_comparison.png
    f1_comparison.png
    conclusion.md

The same random seed and stratified sampling are used for each split so the
comparison is reproducible. Test sets are held out separately for each split.
"""
from __future__ import annotations

import time
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from sklearn.ensemble import ExtraTreesClassifier, GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score, precision_score, recall_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

BASE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BASE_DIR.parent
DATA_PATH = BASE_DIR / "data" / "faultvision_labeled_dataset.csv"
OUTPUT_DIR = PROJECT_DIR / "reports" / "ml_split_comparison"
FEATURES = ["Temperature (°C)", "Vibration (mm/s)", "Pressure (bar)"]
TARGET = "Fault Label"
SEED = 42
SPLITS = [(60, 40), (70, 30), (80, 20)]


def build_models():
    """Fresh model instances for every experiment; no fitted model is reused."""
    return {
        "Random Forest": RandomForestClassifier(n_estimators=300, class_weight="balanced", random_state=SEED, min_samples_leaf=2, n_jobs=-1),
        "Extra Trees": ExtraTreesClassifier(n_estimators=300, class_weight="balanced", random_state=SEED, min_samples_leaf=2, n_jobs=-1),
        "Gradient Boosting": GradientBoostingClassifier(n_estimators=120, learning_rate=0.05, max_depth=2, random_state=SEED),
        "SVM (RBF)": Pipeline([("scaler", StandardScaler()), ("classifier", SVC(C=1.0, kernel="rbf", class_weight="balanced", random_state=SEED))]),
        "Logistic Regression": Pipeline([("scaler", StandardScaler()), ("classifier", LogisticRegression(max_iter=2000, class_weight="balanced", random_state=SEED))]),
    }


def load_dataset():
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Dataset not found: {DATA_PATH}")
    df = pd.read_csv(DATA_PATH)
    missing = [c for c in FEATURES + [TARGET] if c not in df.columns]
    if missing:
        raise ValueError(f"Dataset is missing required columns: {', '.join(missing)}")
    X = df[FEATURES].apply(pd.to_numeric, errors="coerce")
    X = X.fillna(X.median(numeric_only=True))
    if X.isna().any().any():
        raise ValueError("One or more sensor feature columns are entirely empty; cannot impute their values.")
    y = pd.to_numeric(df[TARGET], errors="raise").astype(int)
    if y.nunique() < 2:
        raise ValueError("At least two target classes are required.")
    if y.value_counts().min() < 2:
        raise ValueError("Each target class needs at least two rows for stratified splitting.")
    return X, y, len(df)


def make_charts(results: pd.DataFrame) -> None:
    for metric, filename, title in [
        ("Accuracy", "accuracy_comparison.png", "Test Accuracy by Model and Train/Test Split"),
        ("Macro F1", "f1_comparison.png", "Macro F1 by Model and Train/Test Split"),
    ]:
        pivot = results.pivot(index="Model", columns="Split", values=metric)
        ax = pivot.plot(kind="bar", figsize=(12, 6), ylim=(0, 1), rot=20)
        ax.set_title(title)
        ax.set_ylabel(metric)
        ax.set_xlabel("Model")
        ax.grid(axis="y", alpha=0.25)
        ax.legend(title="Train/Test split")
        plt.tight_layout()
        plt.savefig(OUTPUT_DIR / filename, dpi=160)
        plt.close()


def write_excel(results: pd.DataFrame, summary: pd.DataFrame, notes: list[str]) -> None:
    output_path = OUTPUT_DIR / "comparison_report.xlsx"
    with pd.ExcelWriter(output_path, engine="openpyxl") as writer:
        results.to_excel(writer, sheet_name="All 15 Experiments", index=False)
        summary.to_excel(writer, sheet_name="Split Summary", index=False)
        pd.DataFrame({"Methodology and Limitations": notes}).to_excel(writer, sheet_name="Read Me", index=False)
        for ws in writer.book.worksheets:
            ws.freeze_panes = "A2"
            ws.auto_filter.ref = ws.dimensions
            for cell in ws[1]:
                cell.font = Font(bold=True, color="FFFFFF")
                cell.fill = PatternFill("solid", fgColor="234E70")
                cell.alignment = Alignment(wrap_text=True, vertical="top")
            for column_cells in ws.columns:
                max_len = max((len(str(c.value)) if c.value is not None else 0) for c in column_cells)
                ws.column_dimensions[get_column_letter(column_cells[0].column)].width = min(max(max_len + 2, 12), 54)
            for row in ws.iter_rows(min_row=2):
                for cell in row:
                    if isinstance(cell.value, float):
                        cell.number_format = "0.0000"


def main() -> None:
    X, y, total_rows = load_dataset()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    records = []

    for train_pct, test_pct in SPLITS:
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=test_pct / 100, random_state=SEED, stratify=y
        )
        for model_name, model in build_models().items():
            started = time.perf_counter()
            model.fit(X_train, y_train)
            train_seconds = time.perf_counter() - started
            pred = model.predict(X_test)
            records.append({
                "Split": f"{train_pct}/{test_pct}",
                "Train %": train_pct,
                "Test %": test_pct,
                "Model": model_name,
                "Dataset rows": total_rows,
                "Train rows": len(X_train),
                "Test rows": len(X_test),
                "Accuracy": accuracy_score(y_test, pred),
                "Balanced Accuracy": balanced_accuracy_score(y_test, pred),
                "Precision (Macro)": precision_score(y_test, pred, average="macro", zero_division=0),
                "Recall (Macro)": recall_score(y_test, pred, average="macro", zero_division=0),
                "Macro F1": f1_score(y_test, pred, average="macro", zero_division=0),
                "Weighted F1": f1_score(y_test, pred, average="weighted", zero_division=0),
                "Training Time (seconds)": train_seconds,
            })
            print(f"{train_pct}/{test_pct} | {model_name}: accuracy={records[-1]['Accuracy']:.4f}, macro_f1={records[-1]['Macro F1']:.4f}")

    results = pd.DataFrame(records)
    results["Accuracy"] = results["Accuracy"].round(4)
    results["Balanced Accuracy"] = results["Balanced Accuracy"].round(4)
    results["Precision (Macro)"] = results["Precision (Macro)"].round(4)
    results["Recall (Macro)"] = results["Recall (Macro)"].round(4)
    results["Macro F1"] = results["Macro F1"].round(4)
    results["Weighted F1"] = results["Weighted F1"].round(4)
    results["Training Time (seconds)"] = results["Training Time (seconds)"].round(4)
    results.to_csv(OUTPUT_DIR / "comparison_results.csv", index=False)

    summary = (results.groupby("Split", sort=False)
               .agg(Train_Percent=("Train %", "first"), Test_Percent=("Test %", "first"),
                    Experiments=("Model", "count"), Mean_Accuracy=("Accuracy", "mean"),
                    Mean_Balanced_Accuracy=("Balanced Accuracy", "mean"), Mean_Macro_F1=("Macro F1", "mean"),
                    Mean_Training_Time_Seconds=("Training Time (seconds)", "mean"))
               .reset_index())
    summary.columns = [c.replace("_", " ") for c in summary.columns]
    for col in ["Mean Accuracy", "Mean Balanced Accuracy", "Mean Macro F1", "Mean Training Time Seconds"]:
        summary[col] = summary[col].round(4)

    best_row = results.sort_values(["Macro F1", "Balanced Accuracy", "Accuracy"], ascending=False).iloc[0]
    best_split = summary.sort_values(["Mean Macro F1", "Mean Balanced Accuracy", "Mean Accuracy"], ascending=False).iloc[0]
    majority_baseline = float(y.value_counts(normalize=True).max())
    notes = [
        f"Source dataset: backend/data/{DATA_PATH.name}; rows={total_rows}.",
        f"Features: {', '.join(FEATURES)}; target: {TARGET}.",
        "Each split uses stratified train_test_split and random_state=42. Each model is freshly initialized for each of the 15 experiments.",
        "The held-out test partition is not used to fit that experiment's model. Metrics are evaluated on its held-out test partition.",
        f"Majority-class accuracy baseline on the full dataset: {majority_baseline:.4f}. Compare this with test accuracy, but use balanced accuracy and macro F1 as well because class imbalance matters.",
        f"Highest single-experiment Macro F1: {best_row['Macro F1']:.4f} — {best_row['Model']} at {best_row['Split']} split.",
        f"Best average split by Macro F1: {best_split['Split']} (mean Macro F1={best_split['Mean Macro F1']:.4f}).",
        "Do not assume a higher training percentage must produce better results; compare the measured results.",
        "Target labels are numeric. Their real-world fault meanings must be confirmed from the dataset documentation before interpreting predictions as specific fault types.",
        "This is a single seeded split comparison, not cross-validation. For stronger evidence, repeat with cross-validation and a verified, representative labeled dataset.",
        "Results are for educational/model-comparison purposes and are not validated for real-world safety or maintenance decisions.",
    ]
    write_excel(results, summary, notes)
    make_charts(results)
    conclusion = [
        "# FaultVision AI — Train/Test Split Comparison Conclusion", "",
        f"- Dataset rows: **{total_rows}**; experiments completed: **{len(results)}** (5 models × 3 splits).",
        f"- Best single experiment by Macro F1: **{best_row['Model']}** using **{best_row['Split']}**, Macro F1 **{best_row['Macro F1']:.4f}**, accuracy **{best_row['Accuracy']:.4f}**.",
        f"- Split with the highest average Macro F1: **{best_split['Split']}**, mean Macro F1 **{best_split['Mean Macro F1']:.4f}**.",
        f"- Majority-class baseline accuracy: **{majority_baseline:.4f}**. Check whether model accuracy exceeds this baseline; also consider balanced accuracy and macro F1.",
        "- Interpretation: select a split/model based on measured held-out metrics and the project's goals; higher training percentage does not guarantee better performance.",
        "- Limitation: target labels are numeric and need documented fault meanings. These results are for academic comparison only, not validated operational/safety use.",
        "", "See `comparison_report.xlsx`, `comparison_results.csv`, `accuracy_comparison.png`, and `f1_comparison.png` for full details.",
    ]
    (OUTPUT_DIR / "conclusion.md").write_text("\n".join(conclusion) + "\n", encoding="utf-8")
    print(f"\nCompleted {len(results)} experiments. Reports saved to: {OUTPUT_DIR}")

if __name__ == "__main__":
    main()
