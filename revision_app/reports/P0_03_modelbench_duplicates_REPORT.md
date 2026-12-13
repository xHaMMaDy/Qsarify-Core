# P0-03 ModelBench duplicate reconciliation

ModelBench runs `curate_activity_records` for class-only, measured, and mixed uploads. It reconciles rows across files by the existing target identity fields and RDKit-curated canonical parent before applying column intersection or generating features. Agreeing classes produce one row, conflicting groups are excluded, different targets remain distinct, and missing targets share one unspecified target. Filenames and arbitrary one-hot columns do not define target identity. Successful responses and HTTP 400 responses with zero retained rows include the duplicate policy, alias totals, and curation counts in `summary.activity_curation`.

## Verification

- Uploaded the ten-row SA05 M1 class-only fixture through Flask in one file and in two files in both orders. The single-target fixture retained seven rows, collapsing one agreeing duplicate and excluding two conflicting observations. Assigning the two alternative structures to a second target retained all ten rows.
- Passed stored features and labels into the actual stratified split helper. Neither fixture had any target–parent pair shared between partitions. The tests verified the expected pair labels and canonical-parent fingerprints in each partition. Chemical structures may recur across targets, so the interactive stratified split does not establish chemical novelty across targets.
- Tested union and intersection in both file and row orders with different recognized target columns, distinct `00123` and `123` identities, three legacy aliases, an invalid label, an invalid SMILES, and a missing SMILES. Verified exclusion counts and feature–label alignment. An all-conflict upload returned HTTP 400 with the conflict counts before feature construction even though its filenames and one-hot categories differed.
- The measured and mixed regression tests passed for the available CSV cases. The anonymous integration test trained, tuned, evaluated, and downloaded models using 40 distinct synthetic parents, 20 per class.

Ran the following from `backend` using synthetic inputs. Set `PYTHON_DOTENV_DISABLED=1`, `QSARIFY_QUEUE_WORKERS=0`, and `QSARIFY_MODEL_WORKER_URL` to empty. Set `LOKY_MAX_CPU_COUNT`, `OMP_NUM_THREADS`, `OPENBLAS_NUM_THREADS`, and `MKL_NUM_THREADS` to `1`.

```powershell
.\.venv\Scripts\python.exe -B -m pytest -q -rs tests/test_qsarify_contracts.py tests/test_anonymous_compute.py tests/test_activity_curation.py -k 'modelbench or training or curation or process_data or anonymous'
```

113 passed, 3 skipped, 41 deselected. The skipped XLSX cases require `openpyxl`, which was absent from the local environment. The anonymous tuning test completed with eight scikit-learn convergence warnings.

## Manuscript impact

In `manuscript/02_implementation_methods.md`, under **ModelBench and Machine Learning Methods**, add after “Multiple inputs can be combined using the union or intersection of columns.” Explain that before feature construction, ModelBench reconciles both explicit class and measured activity records across files by target and curated canonical parent. It keeps one row when decisive labels agree and excludes groups with conflicting labels. Rows without a recognized target share an unspecified target, and the same parent can appear under multiple targets.

After “ModelBench compares classifiers using a class-stratified split with a user-controlled test proportion (default 20%).” Add that the interactive split can place the same parent under different targets in both partitions, so those results do not establish performance on chemically novel compounds across targets.
