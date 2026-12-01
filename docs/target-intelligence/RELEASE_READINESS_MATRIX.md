# Target Modeling Workspace Release-Readiness Matrix

Status: living beta audit — not a release approval
Date: 2026-09-12

This matrix is deliberately conservative. A row is `PASS` only when the
implementation, automated coverage, browser evidence, and documentation are
all present. `PARTIAL` means the local/beta slice exists but a release gate is
still open.

| Requirement | Implementation | API / DB object | Automated test | E2E / visual evidence | Documentation | Status |
|---|---|---|---|---|---|---|
| Add ranked target to study list | Target Intelligence card and workspace page | `ti_workspaces`, `ti_workspace_targets` | Existing workspace ownership tests | Authenticated live target workflow passed | Plan, data model, API contract | PASS beta |
| AI structured study plan | `backend/services/study_plan.py` | `ti_study_plans`, `ti_study_plan_versions` | `test_study_plan.py` | Authenticated live provider workflow passed | Plan, API contract | PASS beta |
| User edits/versioning | Workspace manual override controls | study-plan version rows | study-plan validation tests | Authenticated workspace fixture | Plan, API contract | PASS beta |
| Endpoint compatibility and pActivity gate | deterministic validation contract | plan JSON | study-plan tests | Authenticated live plan workflow | Plan scientific rules | PASS beta |
| Explicit collection confirmation | Data Collection handoff and save confirmation | `ti_training_datasets` | dataset route/unit coverage | Authenticated live ChEMBL collection + save passed | API contract | PASS beta |
| Real chemical curation | RDKit curation service | curated dataset columns | `test_dataset_curation.py` | Authenticated fixture passed | Status/progress log | PASS beta |
| Deterministic preparation | Morgan/descriptors/scaffolds/labels | `preparation_summary` | `test_workspace_preparation.py` | Authenticated fixture passed | Data model | PASS beta |
| Durable training run | training job service and worker | `ti_training_runs` | `test_workspace_training_jobs.py` | Authenticated fixture passed through completion | API contract, worker docs | PASS beta / production queue pending |
| Separate per-target training | grouped dataset assembly | artifact `workspace_target_id` | workspace training tests | Authenticated fixture passed | Plan | PASS beta |
| Pooled multi-target training | pooled assembly and target vocabulary | artifact `target_vocabulary`, `training_dataset_ids` | pooled training/prediction tests | Authenticated pooled fixture passed | Scientific rules | PASS beta |
| Model comparison | candidate family training | `ti_model_artifacts` | workspace training tests | Authenticated fixture passed | Plan | PASS beta |
| Classification metrics | training service | artifact metrics JSON | training tests | Authenticated fixture asserts MCC, balanced accuracy, ROC-AUC, PR-AUC, F1, AD, and review screenshot | Plan, execution plan | PASS beta |
| Regression metrics | training service | artifact metrics JSON | training tests | Authenticated regression fixture asserts RMSE, MAE, R², AD, train/test, scaffolds, and review screenshot | Plan, execution plan | PASS beta |
| Applicability domain | Morgan/Tanimoto AD service | artifact AD JSON | training/prediction tests | Deployed-playground visual artifact plus classification review screenshot | Plan | PASS beta |
| Model approval gate | workspace review controls | artifact status `trained/approved/rejected` | artifact route tests | Authenticated fixture passed | API contract | PASS beta |
| Deployment approval gate | server-side digest validation | `ti_model_deployments` | Authenticated deployment contract E2E plus deployment fixture | Authenticated fixture passed | API contract, security docs | PASS beta / production audit pending |
| Deployment deactivate/rollback | owner route + atomic rollback RPC | `rollback_ti_model_deployment` | DB/RLS verification + authenticated fixture | Authenticated fixture passed | API contract/data model | PASS beta / production rollback audit pending |
| Single prediction | workspace playground | deployment prediction route | `test_workspace_prediction.py` | Authenticated fixture passed | API contract | PASS beta |
| Bulk prediction | ordered batch response | deployment prediction route | invalid-row prediction test | Authenticated fixture passed | API contract | PASS beta |
| Unknown pooled target rejection | frozen vocabulary validation | artifact/deployment vocabulary | pooled rejection test | Authenticated pooled fixture passed | Scientific rules | PASS beta |
| Cancellation and retry | worker checks and routes | training-run status/attempt fields | `test_workspace_training_jobs.py` cancellation branch | Authenticated lifecycle fixture exercises Cancel and Retry controls | API contract, execution plan | PASS beta / production worker supervision pending |
| Ownership and RLS | server checks and migrations | all `ti_*` workspace tables | unauth boundaries + DB verification | Auth boundary passed | Security docs | PASS beta |
| Secrets/private path protection | server-only artifact loading; retired sync route tombstoned | no path in browser selects | source/bundle scan + authenticated cross-user E2E + unauth route checks | browser DOM smoke and fixture screenshot audit passed | Security docs, final evidence | PASS beta / production isolation audit pending |
| Quota/cost metadata | expected cost/runtime + daily/concurrent training guards | training run metadata | runtime quota/cost audit + fixture downstream run | fixture paths record zero provider cost | Plan/security-cost audit, final evidence | PASS beta / production budget alerts pending |
| Responsive/accessibility UI | workspace/playground surfaces | N/A | lint/TS | desktop screenshot; tablet/mobile E2E passed for empty state | Impeccable | PASS beta |
| Graphify refresh | updated source graph | `graphify-out/graph.json` | graph refresh command | N/A | Status log | PASS beta |
| Scientific benchmark/expert review | benchmark framework plus 20-case starter set | `benchmark_cases.starter.csv` | strict benchmark tests | N/A | benchmark starter, manuscript docs | OPEN expert-freeze/review gate |
| Production queue/monitoring | beta polling worker supervisor with structured heartbeat and one-shot failure exit; VPS compose artifact and built images | N/A | `test_workspace_training_worker.py` heartbeat tests + compose config/container smoke validation | N/A | architecture/status/progress/deployment docs | OPEN production supervision/alerting gate |
| Full live real-data workflow to deployment | live target/collection E2E plus durable worker | all workspace/deployment objects | separate live/fixture tests | live collection/save passed; fixture training/deployment passed; live provider rerun pending | plan, status, security/cost audit | OPEN external/provider gate |

## Current evidence

- Backend: 119 tests passed.
- Frontend: lint, TypeScript, and the latest production build pass; Next.js
  still emits the existing unrelated dynamic-cookie/header warnings during
  static-page generation.
- E2E: 4 unauthenticated workspace Model Playground/training-run tests passed,
  including tablet/mobile empty-state checks. An authenticated live workflow
  passed through target retrieval, report save, study-list addition, and AI
  study-plan generation, real ChEMBL collection, and dataset save. A fixture-labelled authenticated downstream workflow
  passed through curation, preparation, durable training, approval, deployment,
  and single/bulk prediction. A pooled two-target authenticated fixture also
  passed target selection and target-required prediction. The real 1,878-record ChEMBL collection run
  completed in the live rerun after batched molecule retrieval was added.
- The training-lifecycle fixture passed the workspace Cancel and Retry path;
  visual evidence was captured at desktop, tablet, and mobile sizes.
- The regression fixture, deployment-contract fixture, and authenticated
  cross-user isolation fixture each passed.
- VPS, bootstrap, and personal-PC Compose configurations validated with
  placeholder credentials; local image/container smoke checks passed and no
  VPS deployment was performed.
- Impeccable: no findings on the changed playground and workspace surfaces.
- Visual artifacts: `docs/target-intelligence/visual-review/model-playground-empty-desktop.png`, `model-playground-empty-mobile.png`, `model-playground-fixture-deployed.png`, `workspace-training-lifecycle-{desktop,tablet,mobile}.png`, and `workspace-model-review-classification.png`.
- Graphify: 15,682 nodes, 20,286 edges, 1,420 communities after the final
  refresh; known JSON/config and missing SQL-parser warnings remain.
- Applied migrations include `20260912_target_modeling_training_runs.sql`,
  `20260912_target_modeling_workspace_touch.sql`, and
  `20260912_target_modeling_deployment_rollback.sql`; deployment/training-run
  schema checks confirmed RLS is enabled.
