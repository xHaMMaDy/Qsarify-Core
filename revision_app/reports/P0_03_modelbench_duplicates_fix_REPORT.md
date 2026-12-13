# P0-03 ModelBench manuscript correction

The upload handler in `backend/app.py` validates and previews CSV and Excel tables containing `smiles` and either activity measurement fields or `bioactivity_class` after alias normalization. The process-data handler curates measured and class-only records before feature generation, deriving labels from activity measurements where applicable.

The focused ModelBench contract tests ran locally with `pytest -q -p no:cacheprovider tests/test_qsarify_contracts.py -k modelbench`. All 33 selected tests passed. The measured-label regression uploads a table without `bioactivity_class`, then verifies that process-data derives the expected labels before generating features. It also covers measured inputs with pre-existing labels and class-only inputs.

The upload instructions in `frontend/app/ModelBench/page.tsx` still describe both columns as required. The backend and its contract tests accept measured uploads without the class column.

## Manuscript impact

Updated the opening sentence under Methods > ModelBench and Machine Learning Methods > Data and features in `manuscript/02_implementation_methods.md`. It now describes both sources of Active and Inactive labels. A byte-level comparison verified that the rest of the manuscript, including its line endings and existing edits, was preserved.
