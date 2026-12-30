# P0 production release report — 30 December 2026

## Scope

Promote the exact deployable staging snapshot for the ACK and Collection fixes from private staging to the production web Space, then verify both public prediction domains and the production Workspace lifecycle.

## Promotion evidence

- Staging source revision: `f1520d23dbcf61b6e507180c9ddf9d4adbd4596e`, `RUNNING`.
- Production final revision: `872b677ceba1593fbbbba5611bb039e2dbd32a82`, `RUNNING`.
- Remote file comparison after promotion: zero staging-only files, zero production-only files and zero blob mismatches.
- Production smoke through `release_space.py`: passed Flask health and `/ADPredictModel` checks.

The first production attempt exposed two release defects. Production was older than staging in 31 deployable files, and the release manifest omitted `frontend/app/DataCollection/curate_collection.py`. The latter is imported while Next.js collects page data. The complete staging delta was copied to production, then the omitted module was added. The local release manifest now explicitly allows this required frontend Python asset and includes the worker `artifact_contract.py` service in the worker allowlist.

## Final checks

- `check_preview.py --live`: passed password sign-in, built-in model prediction, 390px mobile viewport and temporary-account removal.
- `check_preview.py --apex`: passed the same checks on the apex domain and removed the temporary account.
- `check_workspace.py --production`: passed conflict rejection, queued training, ready-for-review state, stored joblib checksum, equivalent-input agreement, invalid/blank/excluded-row handling and complete cleanup.
- Collection acceptance was already passed on staging at `f1520d23dbcf61b6e507180c9ddf9d4adbd4596e` with saved dataset and completion-event agreement, 23-table and 21-table cleanup readbacks and both temporary accounts absent.

## Limitations

The production deployment was recovered with direct Hugging Face commits while the release script was blocked by the Space's transient `RUNTIME_ERROR` and then `BUILD_ERROR`. The final state passed the official release smoke checks and both public-domain checks. The release manifest fix is local and should be included in the next application commit.

## Manuscript impact

n/a. The hosted release and checker tooling changed. Collection procedure wording remains qualified and does not claim exactly-once execution.
