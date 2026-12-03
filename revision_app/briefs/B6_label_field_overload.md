# B6_label_field_overload: remove the overloaded `label` field instead of patching its precedence again

## Why this task exists

Five rounds of label-integrity work (B1 and three follow-ups, then B5 and one) each ended with a cross-check finding another place where the wrong value won. Read `revision_app/reports/B5_label_invariants_closing_round_fix__verify_REPORT.md` for the three latest, then this diagnosis.

The three latest findings share one cause. The key `label` carries two incompatible meanings:

- in `backend/services/workspace_training_jobs.py:129–130` a `label` of 0 or 1 is treated as a **binary class alias**, and it overwrites an explicit `bioactivity_class`;
- in `backend/services/workspace_training_jobs.py:131–132` a `label` is treated as a **legacy numeric regression response**;
- `backend/services/activity_curation.py:301` pops `label` from a reconciled record, but the class-only branch returns before reaching that line, so a stale representative `label` survives;
- `backend/services/workspace_preparation.py:66` writes `label` again as the prepared response.

So the same key means "class", "regression response" and "stale leftover" depending on where you stand, and whichever consumer reads it first decides the training example. That is why fixing one site keeps exposing another. Patching precedence a seventh time is not the answer.

## What to do

1. **Give each meaning its own key.** Introduce two distinct, explicit fields, for example `bioactivity_class` (already used) for the class and a separate numeric response key for regression. Pick names that match the existing code's conventions and say what you chose in the report.
2. **Normalise once, at the boundary.** Accept a legacy `label` only where records enter the system (upload parsing, reimport of a saved dataset, legacy stored records), convert it there to the correct explicit field, and record in the audit that a legacy alias was converted. After that single point, no code reads `label`.
3. **Make the stale case impossible.** A reconciled record must not be able to carry a leftover class from a representative row. Prefer constructing the outgoing record from named fields over copying a source row and deleting keys afterwards: the current copy-then-pop pattern is what the early return bypassed.
4. **Reject contradictions rather than resolving them silently.** If a record arrives with both an explicit class and a conflicting legacy alias, reject it with an error the user can understand. Do not pick a winner.
5. **Fix the preparation audit** (`backend/services/workspace_preparation.py:31`): count excluded source observations separately from groups collapsed, so three retained responses report zero exclusions.
6. **Prove it both ways.** For every test, run the input in both orders. An order-dependent label is the defect class this whole series exists to remove.
   - Regression: Active CCO at 6.75 carrying a legacy `label=1`, Active OCC at 6.25, CCN at 6.0. Raw and curated-only training must both use `[6.25, 6.75, 6.0]`.
   - Classification: Inactive CCO with `label=1`, Active OCC, Inactive CCN. Training must exclude CCO and report the conflict, or reject the contradictory input before features.
7. **Grep for the leak.** Finish by searching the backend for every remaining read of a bare `label` key and list them in your report, each marked as the boundary conversion, a test fixture, or removed. If any read remains outside those categories, say why.
8. **Update the invariant matrix** from B5 where these routes changed, and `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md` if the Methods wording is affected.

## Constraints

- Edit only: `backend/app.py`, `backend/services/activity_curation.py`, `backend/services/dataset_curation.py`, `backend/services/workspace_preparation.py`, `backend/services/workspace_training.py`, `backend/services/workspace_training_jobs.py`, `backend/tests/`, `backend/experiments/b1-activity-qualifiers/`, and your report.
- Do not touch `backend/services/target_intelligence.py`, `docs/target-intelligence/` or any `frontend/` path.
- Run `python -m pytest tests -q` from `backend/`. The orchestrator measured 291 passing before this task; none may regress.
- The scientific counts are settled and were reproduced five times: pooled 31,193 → 30,359 groups, 22,903 Active and 7,456 Inactive, 1,011 Active-to-Inactive, 834 exclusions (646 formerly Active, 188 formerly Inactive). Do not re-run the model evaluations unless a fix changes a retained row or a label in the pooled, target-specific or BindingDB inputs; if one does, say which and report before-and-after.
- The authors have approved the two curation rules (a censored measurement at or above the cutoff supports only an Inactive label; a conflicting group is excluded entirely). Do not change them.

## Report

The usual contract sections, plus: the two field names you chose and the one boundary where conversion happens; the grep result from step 7; and the both-orders test results from step 6.
