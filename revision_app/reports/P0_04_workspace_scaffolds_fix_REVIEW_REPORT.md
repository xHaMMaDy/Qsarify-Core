# P0-04 independent review of public artifact downloads

**PASS.** Both public download formats omit `split_assignments`, `fitted_reference_rows` and `manifest_sha256` for complete, absent and incomplete registration. Authorized owner and admin downloads retain the original assignment ledger.

The implementation task used the `codex_2` provider with requested model `gpt-6.3-astra`. This review used `codex_4` with `gpt-6.2-astra`. I reviewed the working-tree diff in `backend/app.py` and `backend/tests/test_workspace_public_artifacts.py` against `8385d6b`, the adjacent private route and the P0-04 reports.

## Route evidence

I exercised the local Flask handlers with a temporary model file, a synthetic sidecar and an in-memory store. The registered summary and sidecar carried different source markers so the returned JSON identified which one the route selected. The complete registration and the sidecar each contained all three private fields.

| Metadata or caller | Standalone manifest | Manifest inside ZIP |
|---|---|---|
| Complete registration with `fitted_reference` | Registered marker, all three fields omitted | Same JSON |
| Absent registration | Sidecar marker, all three fields omitted | Same JSON |
| Partial registration missing `fitted_reference` | Sidecar marker, all three fields omitted | Same JSON |
| Authenticated owner | Exact original sidecar bytes | Exact original sidecar bytes |
| Authorized admin in the selected workspace | Exact original sidecar bytes | Exact original sidecar bytes |

All ten responses returned HTTP 200. Public results retained the model digest, fitted-reference counts and scaffold split seed. Every ZIP had one manifest, the original model bytes and a README. For the private checks I injected a synthetic authenticated identity into the request context and verified the store query used the owner ID for owner access and the workspace ID for admin access. The byte comparison covered the complete assignment entry, including its input index, scaffold group and partition.

## Test evidence

Using the backend virtual environment with bytecode and pytest caching disabled, I obtained these results.

- Focused `test_workspace_public_artifacts.py` run — **6 passed in 2.70 s**, including the registration matrix and the existing public-access checks.
- Seven Workspace test files covering preparation, training, training jobs, fitted references, prediction, public artifacts and the training worker — **137 passed in 42.24 s**, including the six focused tests.
- The two additional files named in the original P0-04 report, `test_dataset_curation.py` and `test_activity_curation.py` — **35 passed in 2.86 s**. Together the nine files account for **172 distinct passing tests**.
- `git diff --check` passed for both reviewed paths.

## Manuscript impact

**n/a for the fallback fix.** It changes what public downloads expose. The scaffold split method and reported results are unaffected. The parent P0-04 report separately identifies the methods edit describing split provenance in the private candidate manifest.

**PASS**
