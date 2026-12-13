# P0-04 Workspace scaffold integrity

## Summary

Resumed the interrupted diff on app revision `8385d6b4487f802274bd98a3cf711c4bc1b14b9c`. Preparation and training now derive RDKit Bemis–Murcko groups from curated parents. Source checks reject conflicting keys before duplicate reconciliation. All acyclic parents share `__acyclic__`. Each newly written candidate sidecar records the selected seed and every eligible row’s scaffold group and partition. Only parameter-optimization rows supply applicability-domain references.

All 170 focused tests passed locally. A separate public-download fallback check identified a follow-up for the owner of `backend/app.py` under Open issues. No commit, deployment, queue, manuscript or changelog changes were made.

## Evidence

[Master Audit P0-04](MASTER_AUDIT_v4.md) and [SA05 W1–W3](SA05_split_leakage_REPORT.md) describe a synthetic Workspace defect. I loaded the baseline training source from `git show 8385d6b:backend/services/workspace_training.py` in memory. I passed the original SA05 rows and supplied keys through its `_features`, then used scikit-learn’s real `GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=13)`. I intersected the partitions after independently curating the source SMILES and deriving Murcko groups. Positions below are zero-based.

| Fixture and baseline supplied keys | Baseline train / test | Shared parents / scaffolds before | Corrected train / test with keys absent or correct | Shared parents / scaffolds after |
|---|---|---|---|---|
| W1 separate classification, x y x y | 0,2 / 1,3 | 0 / 2 | 0,1 / 2,3 | 0 / 0 |
| W2 pooled classification, x x x x y y | 0,1,2,3 / 4,5 | 2 / 1 | 0,1,4,5 / 2,3 | 0 / 0 |
| W2 regression, x y x | 0,2 / 1 | 1 / 1 | 0,1 / 2 | 0 / 0 |
| W3 four acyclic parents, x x y y | 0,1 / 2,3 | 0 / 1 | Rejected, only one real group | No split |

The corrected trainer rejects the original conflicting keys in all four cases. W1 previously shared both `__acyclic__` and `c1ccccc1`. W2 pooled classification now keeps `CCO/OCC` and `CCN/CC[NH3+].[Cl-]` together across targets. Regression retains both ethylamine responses (6 and 5) on the same side. The pinned single-observation regression test partition exercises membership only. It provides no performance evidence.

- [Preparation](../../backend/services/workspace_preparation.py#L22) and [durable input loading](../../backend/services/workspace_training_jobs.py#L90) validate source keys, including agreeing duplicates whose metadata can disappear during reconciliation. Jobs prefer stored original records, fall back to curated records, and discard external scaffold metadata after validation. The error identifies the dataset, source position, parent, expected key and supplied key.
- [Shared derivation and features](../../backend/services/workspace_training.py#L56) use the molecule that supplies the features. Missing, null or empty keys require derivation. Nonempty keys must match exactly. Exceptions, missing RDKit output and empty output for ring systems fail explicitly. Invalid input structures continue through the existing exclusion policy. Curation imports remain local to web/training paths.
- [Splitting](../../backend/services/workspace_training.py#L449) requests 20% of groups and tries seeds 13, 42 and 77 in order. Classification requires both classes on both sides. One test forces selection of seed 42 after seed 13 yields a single-class evaluation partition. The outer split applies globally within each fitted model, including all targets in a pooled fit.
- [Candidate sidecar](../../backend/services/workspace_training.py#L556) adds `scaffold_split` version `workspace-scaffold-split-v1`, including RDKit version, grouping policy, fraction and actual seed. The SHA-256-covered `split_assignments` list joins by zero-based `record_index` in the trainer input after durable reconciliation and before feature exclusions. `scaffold_group` is the zero-based ordinal in the sorted, distinct eligible scaffold keys. `partition` is `fitted`, `internal_validation` or `test`. Fitted rows retain their original row IDs, exact keys and fingerprints, plus the corresponding index. The ledger contains no structures, responses or target identifiers. Reconstructing exact evaluation chemistry requires the ordered inputs. The registered summary omits both row lists.
- SA05 A1 separately reconstructed **zero** shared parents and scaffolds for each historical Table 3 scaffold split. The seed-42 diagnostic also matched saved membership. This task did not rerun or change those archives, and the synthetic leakage evidence gives no basis to revise those scores.

## Tests

Local Windows backend virtual environment, Python 3.12.0, scikit-learn 1.8.0 and RDKit 2026.03.1. Both libraries match [requirements-lock.txt](../../backend/requirements-lock.txt), SHA-256 `2c70a641b387d1ebafe4f8c54eb489df0ce9061bcee0b2082ee797e06ec38911`.

From the project root in PowerShell

```powershell
$env:PYTHON_DOTENV_DISABLED="1"
$env:QSARIFY_QUEUE_WORKERS="0"
$env:QSARIFY_MODEL_WORKER_URL=""
$env:LOKY_MAX_CPU_COUNT="1"
$env:OMP_NUM_THREADS="1"
$env:OPENBLAS_NUM_THREADS="1"
$env:MKL_NUM_THREADS="1"
Set-Location backend
.venv/Scripts/python.exe -B -m pytest -p no:cacheprovider -q tests/test_workspace_preparation.py tests/test_workspace_training.py tests/test_workspace_training_jobs.py tests/test_workspace_fitted_reference.py tests/test_workspace_prediction.py tests/test_workspace_public_artifacts.py tests/test_workspace_training_worker.py tests/test_dataset_curation.py tests/test_activity_curation.py
```

**170 passed in 45.00 s** on the final seven-file source and test diff. No warnings, failures or skips were reported. The initial recovered five-suite run passed 112 tests before the additional implementation and coverage.

- [Direct training](../../backend/tests/test_workspace_training.py#L60) checks both input orders, missing and matching keys, exact audit conflicts, excluded input positions, the seed retry, one-group and class-infeasible failures, and three forced derivation failures. The overlap assertions use real scikit-learn splits and a separate RDKit `GetScaffoldForMol` calculation.
- [Durable jobs](../../backend/tests/test_workspace_training_jobs.py#L156) exercise raw and fallback records, measured duplicates, pooled classification and repeated regression responses with synthetic in-memory stores. Conflicts fail before the training call and create no artifact.
- [Fitted references](../../backend/tests/test_workspace_fitted_reference.py#L142) retain the 10,001st fitted row and similarity 1.0. The MLP excludes positions 5 and 16 for validation and 20 and 21 for outer evaluation, leaving 18 fitted references. Histogram boosting retains 10,000 rows without automatic early stopping and 9,000 optimization rows from 10,001 with it enabled. Fixed outer splits are confined to controlled membership tests.
- The [four-file worker test](../../backend/tests/test_workspace_prediction.py#L89) exercised the copied worker services in a local subprocess with mocked transport. A separate temporary-file probe trained W1 with absent keys using each of the baseline and current writers and loaded each sidecar with the opposite reader. Both yielded two fitted A references and identical logistic metrics and applicability-domain summaries.
- `git diff --check` passed on the seven owned files. SHA-256 of the raw `git diff --binary 8385d6b --` output restricted to the following paths was `b52411ffa3caa1b60a4c0efa8f33fdc20cc1d5c627fcc301bd24798932472652`.

```text
backend/services/workspace_training.py
backend/services/workspace_preparation.py
backend/services/workspace_training_jobs.py
backend/tests/test_workspace_fitted_reference.py
backend/tests/test_workspace_prediction.py
backend/tests/test_workspace_training.py
backend/tests/test_workspace_training_jobs.py
```

## Open issues

- **Public-download fallback requires integration attention.** In a local Flask test with an enabled synthetic public deployment, the registered summary returned zero assignment rows. Removing the registered summary forced the existing [sidecar fallback](../../backend/app.py#L2795), which returned four numeric group/position and partition records. Both responses omitted fitted chemical records. The fallback filters `fitted_reference_rows` but does not know about `split_assignments`. The owner of this out-of-scope route should exclude the new list as well and extend the [public manifest and bundle test](../../backend/tests/test_workspace_public_artifacts.py#L58) to cover missing registration before release.
- This is local implementation evidence. Independent verification and hosted checks remain with the parent. Older sidecars retain their actual provenance. New assignments are not inferred for them. Internal early-stopping partitions follow the estimator’s row-based policy. Scaffold separation applies to the outer split. P0-05 owns interpretation of scores used to rank candidates.

## Manuscript impact

**Pending parent edit.** In v4 [Implementation and methods, Target Modeling Workspace](<../../Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md#L41>), after “The user confirms the plan and chooses separate or pooled modelling.” add the following sentences.

> The Workspace derives Bemis–Murcko scaffolds from curated parent structures with RDKit and rejects conflicting supplied scaffold identifiers. All acyclic parents form one group. Each model reserves 20% of scaffold groups for candidate comparison, rounded up to a whole group. Pooled models assign each scaffold across all targets together. The splitter tries seeds 13, 42 and 77 in order and requires both classes in each classification partition. Training stops if fewer than two groups remain or none of the attempted splits meets the class requirement.

In the next paragraph, after “This reference set excludes rows reserved for internal early-stopping validation.” add the following sentence.

> The candidate manifest records the selected seed and links each eligible training input position to its scaffold group and its role in fitting, internal validation or candidate comparison.

Retain the existing fitted-reference exclusions and Table 3 results. The parent owns the v4 changelog and manuscript changes.
