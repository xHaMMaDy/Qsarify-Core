# P0-04 workspace scaffolds public fallback fix

## Summary

Updated the public manifest and ZIP fallback in `backend/app.py` to remove `split_assignments` together with `manifest_sha256` and `fitted_reference_rows`. Added synthetic coverage for complete, absent and incomplete registered metadata across both public manifest and ZIP downloads. The private owner/admin sidecar path is unchanged.

## Evidence

The public route uses registered summary metadata when it contains `fitted_reference` and reads the sidecar when registration is absent or incomplete. The sidecar includes numeric scaffold group and partition assignments. The public serializer now excludes that field in every branch while preserving unrelated metadata.

## Tests

Focused public-artifact tests

```text
backend/.venv/Scripts/python.exe -B -m pytest -p no:cacheprovider -q tests/test_workspace_public_artifacts.py
6 passed in 6.21s
```

The complete P0-04 suite from the scaffold revision was also run with the required offline worker and thread-limit environment.

```text
backend/.venv/Scripts/python.exe -B -m pytest -p no:cacheprovider -q \
  tests/test_workspace_preparation.py tests/test_workspace_training.py \
  tests/test_workspace_training_jobs.py tests/test_workspace_fitted_reference.py \
  tests/test_workspace_prediction.py tests/test_workspace_public_artifacts.py \
  tests/test_workspace_training_worker.py tests/test_dataset_curation.py \
  tests/test_activity_curation.py
172 passed in 45.21s
```

The public-artifact cases cover complete, absent and incomplete registration for both manifest and ZIP responses. All responses preserve the expected public metadata while excluding `manifest_sha256`, `fitted_reference_rows` and `split_assignments`. `git diff --check` passed for the three scoped files.

## Open issues

None identified for this scoped fallback fix. No deployment or hosted checks were performed.

## Manuscript impact

n/a. This is a public-download privacy correction and does not change the documented scaffold split method or scientific results.
