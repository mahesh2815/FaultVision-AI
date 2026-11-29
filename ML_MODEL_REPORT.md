# FaultVision AI — ML training report

## Training setup

- Labeled data: `backend/data/faultvision_labeled_dataset.csv`
- Rows: 1,000
- Features: Temperature (°C), Vibration (mm/s), Pressure (bar)
- Target: `Fault Label` (numeric labels 0, 1, 2; source does not document their meanings)
- Split: stratified 80% train / 20% test, fixed random seed 42
- Training rows: 800
- Held-out test rows: 200

## Held-out test results

| Model | Accuracy | Balanced accuracy | Macro F1 |
|---|---:|---:|---:|
| Random Forest | 54.5% | 35.0% | 34.4% |
| Extra Trees | 47.5% | 36.1% | 35.8% |
| Gradient Boosting | 57.0% | 31.7% | 26.0% |
| Support Vector Machine (RBF) | 33.0% | 29.3% | 28.2% |
| Logistic Regression | 31.5% | 32.3% | 28.9% |

Metrics are in `backend/models/training_metrics.json`, including per-class reports and confusion matrices. Saved model artifacts are `backend/models/*.joblib`.

## Important limitation

The dataset is imbalanced (609 class 0, 303 class 1, 88 class 2) and the available sensor features show weak separation between the classes. A classifier that always predicts class 0 would already score about 60.9% accuracy on the full dataset; none of these models beats that simple baseline on held-out accuracy. Therefore these five models are implemented and trained for project/demo evaluation, but **they are not validated for real-world maintenance or safety decisions**. Get verified labels with defined fault meanings and more representative sensor signals before relying on predictions. The API intentionally returns numeric class IDs rather than inventing fault names.

## Compare three train/test splits

Run `python -m backend.compare_train_test_splits` from the project root to execute 15 experiments (five classifiers × 60/40, 70/30, and 80/20 stratified splits). Results and generated graphs are saved under `reports/ml_split_comparison/`. The bundled comparison outputs were generated from the bundled dataset with seed 42. See that folder for CSV, Excel, charts, and the data-driven conclusion. These are single-split comparisons, not cross-validation.
