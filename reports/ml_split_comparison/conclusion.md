# FaultVision AI — Train/Test Split Comparison Conclusion

- Dataset rows: **1000**; experiments completed: **15** (5 models × 3 splits).
- Best single experiment by Macro F1: **Extra Trees** using **80/20**, Macro F1 **0.3577**, accuracy **0.4750**.
- Split with the highest average Macro F1: **80/20**, mean Macro F1 **0.3065**.
- Majority-class baseline accuracy: **0.6090**. Check whether model accuracy exceeds this baseline; also consider balanced accuracy and macro F1.
- Interpretation: select a split/model based on measured held-out metrics and the project's goals; higher training percentage does not guarantee better performance.
- Limitation: target labels are numeric and need documented fault meanings. These results are for academic comparison only, not validated operational/safety use.

See `comparison_report.xlsx`, `comparison_results.csv`, `accuracy_comparison.png`, and `f1_comparison.png` for full details.
