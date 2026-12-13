# P0-05 · Workspace candidate selection analysis

## Summary

Changing only comparison responses changed the top family in all four synthetic comparisons. Training membership, scaffold assignments, predictions and classification probabilities stayed fixed.
Keep the authorized single-split comparison and API. Identify all scores from that partition as exploratory model-selection evidence, with MCC or R² as the ranking criterion.
The selected score remains subject to selection bias. No independent evaluation exists in this path. Ranking has no approval or deployment effect.
This is a read-only analysis of a changing P0-04 working tree. Only this report was written.

## Evidence

### Decision and scope

`plan.md:102–108` (05.1–05.5), `revision_app/reports/MASTER_AUDIT_v4.md:41` and its CSV row 6 allow exploratory reporting. `revision_app/briefs/P0_05_workspace_selection.md` chooses that option. The experiment repeats `SA06_training_selection_REPORT.md:46–71` and `SA09_training_inference_REPORT.md:46–84` and adds pooled regression. SA06 P6 and the current code distinguish ranking from release. SA09's historical zero-training-target prediction is a separate inference issue. These probes never invoked inference on a deployment.

### Which responses are used

| Stage | Current behavior and source |
|---|---|
| Eligibility and grouping | Durable jobs curate and reconcile input activities before fitting (`backend/services/workspace_training_jobs.py:70–152`). In `backend/services/workspace_training.py:88–142`, eligible labels are Active/Inactive or finite pIC50. The pooled target vocabulary precedes splitting. Scaffold keys derive from curated parents. |
| Partition choice | Lines 453–470 try grouped splits with 20% of groups and seeds 13, 42, 77 in order. Classification checks both labels occur on each side and takes the first feasible split. Thus response changes can also affect split feasibility. Both perturbations preserved feasibility and the selected seed. Regression has no such balance test. There is one accepted split per scope. |
| Fitting | Lines 400–441 and 481–510 pass only outer training features and responses to each estimator. Scaling is fitted there. Internal early-stopping validation, when used, comes from outer training. Fitted AD references exclude those validation rows and comparison rows. |
| Scoring and selection | Lines 510–531 and 573–593 calculate metrics against the other partition and maximize MCC or R². All metrics on this partition share its reuse limitation, including metrics outside the ranking criterion. The same responses help choose the reported family. No further untouched partition is scored. |
| Persistence and review | `workspace_training_jobs.py:214–270` produces one result for each separate target and one for the pooled scope when both are requested. Parent `result_summary.groups[]` carries each result. Artifacts link to their scope's run. Every candidate starts `ready_for_review`. An explicit artifact ID is required for review and a separate deployment action is required. |

### Reproduction results

Each cell reports the two scores in family order. The first family won before perturbation and the second won afterwards. No ties occurred in these four comparisons.

| Fixture and criterion | Family order | Original | Changed comparison responses |
|---|---|---:|---:|
| SA06 separate MCC | Logistic, SVC | 1, 0.577350 | 0.577350, 1 |
| SA06 separate R² | Linear, SVR | 1, 0.000099 | −8258.261237, 1 |
| SA09 pooled MCC | Logistic, SVC | 1, 0 | −1, 0 |
| Pooled R² extension | Linear, SVR | 0.993632, 0.068123 | −631.680082, 1 |

SA06 used 16 training rows and comparison indices 4–7. Original comparison responses were [0, 0, 1, 1] or [−100, −1, 1, 100]. The replacements were the SVC predictions [1, 0, 1, 1] or full-precision SVR predictions. SA09 used eight A rows for training and two B rows at indices 2 and 3 for comparison. Reversing [1, 0] to [0, 1] changed logistic MCC from 1 to −1. SVC predicted [0, 0] both times. The pooled regression extension replaced [7, 6] with SVR predictions. Small replacement-response variance explains the large negative R² values. These deliberately constructed changes isolate selection sensitivity. They cannot quantify expected optimism or revise a published performance estimate.

### Smallest defensible implementation

The following paths are for a future writer after P0-04 review. The existing brief names the three production files and permits relevant backend tests and focused UI checks. No P0-05 write task was present in the inspected queue. The specific test paths below are a proposed narrow assignment.

| Path | Change or check |
|---|---|
| `backend/services/workspace_training.py` | Build one public-safe comparison description per scope, attach it to the returned group, each candidate and the manifest **before** serializing and hashing the sidecar (lines 536–580). Use existing P0-04 split metadata. Preserve existing names, numeric metrics, `selection_score`, `best_model`, `test_records`, partition codes, feature schema and artifact compatibility. Keep per-record information private. |
| `backend/services/workspace_training_jobs.py` | Carry that description explicitly through the group and candidate allowlists in `_safe_result` (155–171) and into each registered `model_card` (255). Keep the registered manifest consistent with the serialized summary (260). Test both scopes, parent summaries, child artifact IDs and review status. Avoid one global winner or seed across groups. |
| `frontend/components/target-intelligence/StudyCandidateReviewPanel.tsx` | Read metadata from `model_card`. The artifacts GET includes the card and metrics, excluding the manifest. Lines 9–12 and 34–39 currently show “Test rows”, take the first six metric entries and render nested objects as a dash. Use “Comparison rows” for known records, surface the criterion and score by key regardless of order, and show the warning adjacent to scores for every status. Format known nested fields legibly. Preserve zero, negative scores and missing values distinctly. Keep explicit review and owner/admin links. |
| `backend/tests/test_workspace_training.py`, `backend/tests/test_workspace_training_jobs.py` | Cover both perturbations, ties, unavailable criteria, single-family output, legacy rows, safe summaries, cards, registered and private manifests, checksum and absence of automatic approval. |
| `backend/tests/test_workspace_public_artifacts.py`, `backend/tests/test_workspace_fitted_reference.py` | Check download policy, summary-only manifest and ZIP, sidecar integrity and legacy compatibility. Re-run existing coverage and extend only where required. |
| `frontend/e2e/workspace-candidate-review.spec.ts` (proposed new focused check) | Mock the artifact response locally. Exercise nested metadata, a criterion beyond the first six keys, true zero, negative, null and old rows. Check warning visibility after review, no automatic PATCH or deployment, explicit ID on confirmation and role-specific download controls. |

A small additive object such as `selection` can carry `role=exploratory_model_selection`, `criterion=mcc|r2`, `direction=maximize`, `independent_evaluation=false`, an explicit limitation, and the split method, version, accepted seed, comparison count and link to the existing partition code. Keep the metric dictionary numeric. Reuse the existing score fields. Do not add measured values or raw records to public exports. A single candidate can use the same comparison description without claiming it beat alternatives. State the tie policy when applicable. Coordinate field names with P0-14.

Suggested UI text for a known run is “Exploratory comparison. Candidates were ranked by MCC on this scaffold split. These scores do not independently estimate the selected model’s performance.” Substitute R² for regression. For old or incomplete metadata use “Score provenance unavailable. Independent performance has not been established.” Keep the stored metrics and neutral row labels. Do not retrofit a seed, criterion, split guarantee or winner.

**Read-only dependencies.** Under `frontend/app/api/target-intelligence/workspaces/[workspaceId]/`, the training-run routes already return `result_summary`. `artifacts/route.ts` restricts PATCH to owner, admin or reviewer. `artifacts/[artifactId]/download/route.ts` limits private downloads to owner/admin. `StudyTrainingPanel.tsx` displays progress and candidate counts, with no score rendering found. `backend/app.py:2701–2747,2753–2810` serves the private sidecar and bundle, and separately gates public/unlisted downloads on enabled policy, ready deployment and approved/deployed artifact. The public path normally serializes the registered summary. Keep the model binary unchanged. No route, database, permission, worker, training-panel or deployment changes are needed for the ordinary P0-05 propagation path.

## Tests/commands

Inspected the plan, audit, brief, queue, SA06 and SA09, source, tests and active v4 Methods with PowerShell `Get-Content`, `rg -n`, `git status --short`, `git rev-parse --short HEAD` and `Get-FileHash`. App HEAD was `8385d6b`, paper HEAD `d4e9a67`. P0-04 was changing locally. Repeated all four comparisons after split assignments appeared and checked actual serialized membership. SHA-256 for the repeated probe snapshot:

- Training service `b418e1cb7ebedeaf63ad849fe0f2465f5a30abf57836049b3639d1234111cf5a`
- Job service `947f50d7b6f37af22b5ba9aae4ac970d3850d1b14d22711789e2bb61d6a1a204`
- Review panel `d1425f95e5c2ef6ca06615dabc9472e1616c26af98ca3eeea20cf33029f8e248`

Python 3.12.0, scikit-learn 1.8.0, NumPy 2.4.4 and RDKit 2026.03.1. Four paired checks passed. Both candidates' serialized memberships matched the expected seed-13 indices on both runs, with no shared groups. The first pipeline's scaler count matched training size. Independently recomputed scores matched the service. Prediction arrays and classification probabilities were exactly equal across the paired fits. The matrix probe supplies synthetic features. The pooled probe uses actual curation, features and scaffold generation. Both use real estimators, splitting, selection and in-memory sidecar serialization. File operations and estimator persistence were mocked.

<details>
<summary>Reproduce from the project root in PowerShell without writing artifacts</summary>

```powershell
$env:PYTHON_DOTENV_DISABLED='1'
$env:QSARIFY_QUEUE_WORKERS='0'
$env:QSARIFY_MODEL_WORKER_URL=''
$env:LOKY_MAX_CPU_COUNT=$env:OMP_NUM_THREADS=$env:OPENBLAS_NUM_THREADS=$env:MKL_NUM_THREADS='1'
Push-Location backend

try {
@'
import sys, sklearn, numpy as np, hashlib, pathlib, types, json, rdkit
from unittest.mock import patch
from rdkit import RDLogger
RDLogger.DisableLog("rdApp.warning")
sys.modules["services"]=types.ModuleType("services")
sys.modules["services"].__path__=["services"]
from services import workspace_training as w
print(sys.version,sklearn.__version__,np.__version__,rdkit.__version__)
print(hashlib.sha256(pathlib.Path(w.__file__).read_bytes()).hexdigest())
smiles="Cc1ccccc1 Oc1ccccc1 CC1CCCCC1 OC1CCCCC1 Cc1ccncc1 Oc1ccncc1 CC1CCCC1 OC1CCCC1 Cc1ccoc1 Oc1ccoc1".split()
def run(task, pooled=False):
    cla=task=="classification"
    names=["logistic_regression" if cla else "linear_regression","support_vector_machine"]
    if pooled:
        rows=[dict(smiles=s,target_identity="B" if i in (2,3) else "A",bioactivity_class=["Active","Inactive"][i%2],pIC50=7.0-i%2) for i,s in enumerate(smiles)]
        X,y,g,targets,vocab=w._features(rows,pooled=True,task_type=task)
        y=np.array(y)
    else:
        X=np.zeros((20,2054),dtype=np.float32)
        X[:,-1]=np.tile([-2,-1,1,2],5)
        X[4:8,-1]=[-100,-1,1,100]
        y=np.tile([0,0,1,1],5) if cla else X[:,-1].astype(float)
        g=np.repeat(range(5),4)
        rows=[]
    tr,te=next(w.GroupShuffleSplit(n_splits=1,test_size=.2,random_state=13).split(X,y,g))
    print(task,pooled,te,sorted(set(g[tr])&set(g[te])))
    initial=y.copy()
    def fake_features(*args,eligible_rows,**kw):
        eligible_rows.extend(dict(record_index=i,curated_smiles="C",workspace_target_id=None) for i in range(len(y)))
        return X,y.tolist(),g,np.repeat("A",20),[]
    def trial():
        estimators=[]
        with patch.object(w,"_features",w._features if pooled else fake_features),patch.object(w.Path,"mkdir"),patch.object(w.Path,"read_bytes",return_value=b"x"),patch.object(w.Path,"stat",return_value=types.SimpleNamespace(st_size=1)),patch.object(w.Path,"write_bytes") as writes,patch.object(w.Path,"replace"),patch.object(w.joblib,"dump",side_effect=lambda e,p:estimators.append(e)):
            result=w.train_workspace_dataset(rows,task_type=task,architecture="pooled_multitarget" if pooled else "separate_models",model_names=names,workspace_id="00000000-0000-0000-0000-000000000001",artifact_root="unused")
        assert len(writes.call_args_list)==2
        for call in writes.call_args_list:
            m=json.loads(call.args[0])
            for part,idx in [("test",te),("fitted",tr)]:
                assert [r["record_index"] for r in m["split_assignments"] if r["partition"]==part]==idx.tolist()
        assert result["train_records"]==len(tr) and result["test_records"]==len(te)
        assert estimators[0][0].n_samples_seen_==len(tr)
        scores=[]; checks=[]
        for name,est in zip(names,estimators):
            c=result["candidates"][name]
            assert c["manifest"]["fitted_reference"]["split_seed"]==13
            p=est.predict(w.sparse.csr_matrix(X[te]) if name=="linear_regression" else X[te])
            metric=w.matthews_corrcoef(y[te],p) if cla else w.r2_score(y[te],p)
            np.testing.assert_allclose(c["selection_score"],metric)
            scores.append(metric); checks.append(p)
        if cla: checks.extend([e.predict_proba(X[te]) for e in estimators])
        print(result["best_model"],scores,"predictions",checks[:2])
        return result["best_model"],checks
    a,p=trial()
    y[te]=1-y[te] if pooled and cla else p[1]
    if pooled:
        for i in te:
            if cla: rows[i]["bioactivity_class"]=["Inactive","Active"][int(y[i])]
            else: rows[i]["pIC50"]=float(y[i])
        X2,y2,g2,_,_=w._features(rows,pooled=True,task_type=task)
        for u,v in [(X,X2),(y,y2),(g,g2)]: np.testing.assert_array_equal(u,v)
    np.testing.assert_array_equal(initial[tr],y[tr])
    assert not np.array_equal(initial[te],y[te])
    b,q=trial()
    for u,v in zip(p,q): np.testing.assert_array_equal(u,v)
    assert [a,b]==names
    print("PASS")
for pooled in (False,True):
    for task in ("classification","regression"): run(task,pooled)
'@ | ./.venv/Scripts/python.exe -B -
} finally { Pop-Location }
```

</details>

Additional edge probes used the same ten structures as a single target A in `separate_models`, running both family orders. Replacing index 3 with `CCC1CCCCC1` gave a genuine 0/0 MCC tie. Removing index 3 for regression left one comparison row. Setting both comparison responses to 7 gave a constant two-row response. Both regression cases returned 0/0 and chose the first family. Reversing request order reversed all three tied winners. Code uses insertion order after deduplication and Python `max`. Singleton R² is explicitly zero-filled at line 529. Constant responses pass through the library's finite default.

## Open issues

- Preserve the first-requested rule for genuine finite ties and report the tie. An undefined R² cannot establish a tie or winner. Distinguish singleton, constant and nonfinite cases from real zero before ranking. Exclude invalid criteria and represent unavailable scores with an explicit reason. If none are usable, return no scientific winner. Coordinate the precise failure/null contract with P0-07 before changing existing success behavior. Preserve valid negative R².
- Public fallback deserves a P0-04 privacy check. At the inspected snapshot `backend/app.py:2793–2796` falls back to private sidecar JSON when the registered summary lacks `fitted_reference`. Its exclusion list removes `fitted_reference_rows` and `manifest_sha256` but omits the new `split_assignments`. That could expose row indices, group codes and partitions through an otherwise authorized public download if registration is incomplete. Normal registered summaries omit the ledger. Test both manifest and ZIP paths. Route remediation would require separate ownership outside the P0-05 brief. No hosted exposure was established.
- A genuinely independent estimate would require making every selection decision within training data, for example with inner scaffold-grouped validation, locking the choice and evaluating it on a separate untouched outer set. Perturbing outer responses under fixed membership must then leave the selection unchanged. This is outside the authorized comparison mode. Relabeling leaves the selection bias in place.
- Durable jobs, browser rendering, downloads and access checks were inspected statically only. No endpoint, live data, credential, network, deployment, queue edit, commit or delegate was used. Recheck the final P0-04 diff before implementation. This analysis does not close the implementation gate.

## Manuscript impact

In `Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:41`, **Target Modeling Workspace**, expand “Candidate review includes task-specific metrics and applicability-domain summaries.” Keep the subsequent deployment-approval and access sentences. Proposed wording after P0-04 verification:

> Within each target-specific or pooled analysis, the Workspace compares model families on one scaffold-disjoint partition. It ranks candidates by the Matthews correlation coefficient for classification or R² for regression. The same observations guide selection, so these scores support exploratory comparison and cannot independently estimate the selected model’s performance. Reviewers also see applicability-domain summaries.

After implementation and export verification, add to the manifest description at line 43 “The manifest identifies the comparison partition, the ranking criterion and the exploratory purpose of the scores.” Coordinate this sentence with the P0-04 manuscript owner. No change to ModelBench, the archived scaffold benchmark, Table 3, bundled full-fit results or unrelated limitations follows from these fixtures. The manuscript and changelog were left to the parent as instructed.
