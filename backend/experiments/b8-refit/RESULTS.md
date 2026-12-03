# B8 refit results

The corrected training export retains 30,359 target–compound groups at 10,000 nM, with 22,903 Active and 7,456 Inactive. Of the retained groups, 26,715 have point estimates and 3,644 are supported only by decisive bounds. The full-data candidate uses 2,058 inputs in Flask's expected order, 200 trees, and estimator seed 42.

| Artefact | SHA-256 |
|---|---|
| `corrected_training.csv` | `6fad2c3b1dceab7a0a78a273565ab25bb3989bd9bf3bb952065f30976a9de3df` |
| `final_tuned_model.pkl` | `3b925f18a790b3cda8b7ea5c491f82a9c10f70cb80385e86a714a87bde7e7890` |

The contract test passed for both the legacy bundled fixture and corrected candidate. The full backend suite passed 311 tests. Neither sidecar records a joblib version. Both binaries loaded with joblib 1.5.3 in the verification environment.

## Scaffold-disjoint replay

| Split seed | Held-out groups | Overlapping scaffolds |
|---:|---:|---:|
| 13 | 5,827 | 0 |
| 42 | 5,879 | 0 |
| 77 | 5,968 | 0 |

The 100-tree replay reproduced corrected Table 3. Balanced accuracy was 0.7178 ± 0.0037 for 100 trees and 0.7194 ± 0.0035 for 200 trees, reported as mean ± sample standard deviation. Both scores describe forests fitted separately for each split. Predictive accuracy and independent calibration of the full-data candidate remain unmeasured. The clean follow-up replay matched all three archived result files byte for byte. See [the three-seed summary](benchmark-random-forest/repeated_summary.json).

Use the complete seed list to reproduce both forest estimates from the project root.

```powershell
$env:PYTHON_DOTENV_DISABLED = '1'
$env:JOBLIB_MULTIPROCESSING = '0'
& backend/.venv/Scripts/python.exe backend/experiments/b8-refit/benchmark_corrected.py --input backend/experiments/b8-refit/corrected_training.csv --output backend/experiments/b8-refit/benchmark-random-forest --one-hot-column target_name --seeds 13,42,77 --models RandomForestClassifier
```

## Release check

The comparison archive records seven All Targets examples, with five target results each. Confirm class and confidence in the UI. Inspect the `/api/predict` response for domain status, maximum similarity, reference scope and reference target. Use [the artefact comparison](artifact_comparison.json) under `examples.refit`, with an absolute tolerance of `1e-8` for numeric fields. The archived Donepezil batch check for AChE gives Active, confidence 0.745 and `IN_DOMAIN`.
