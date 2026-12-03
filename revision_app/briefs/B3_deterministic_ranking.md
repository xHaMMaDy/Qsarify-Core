# B3_deterministic_ranking: the same inputs must give the same candidate order

**Run only after B1 is committed.** It touches `backend/services/`.

## Why this task exists

Four independent referees reviewed the Journal of Cheminformatics manuscript on 3 December 2026. Read `Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/reviews/synthesis/2026-12-03_round1_synthesis.md`, finding 7, and the detail in `reviews/reviewer-2_software-usability/` and `reviews/reviewer-1_evaluation/` (read-only).

1. **Ranking is not deterministic.** `backend/services/target_intelligence.py` collects parallel enrichment results in completion order, and supplies an accession tie-break only for null composite scores. 17 of the 20 frozen benchmark reports contain equal numeric scores. Ordering tied candidates in the least versus the most favourable order moves mean NDCG@10 between **0.795 and 0.807** on the stored candidate lists. A reported ranking metric must not depend on which worker finished first.
2. **The hit counter is mislabelled.** The candidate card labels its counter "Direct literature records", but the BACE1 example has three unique source identifiers and six counted hits. Unique sources and scoring hits are different quantities and both matter to a reader.

## What to do

1. **Make the order total and reproducible.** Sort candidates by the composite score, then by an explicit, documented secondary key for ties (an accession string order is acceptable and is already used for null composites), then by any further key needed so that no two candidates can compare equal. Apply it to every ranking path, including the null-composite case and any path that currently relies on completion order.
2. **Remove completion-order dependence** wherever parallel enrichment results are gathered: collect into a keyed structure and sort at the end, rather than appending as futures resolve.
3. **Prove it.** Add a test that runs the same stored input through the ranking twice with the parallel workers forced to finish in different orders (shuffle or stub the executor), and asserts an identical candidate sequence. Add a test for a list with tied scores.
4. **Recompute the ranking metrics** over the stored frozen reports with the deterministic order, and report the new values of precision at rank 1, recall at rank 10, NDCG@10 and the normalization F1 for both the live-source and frozen-source runs. Write the outputs beside the existing ones; do not overwrite.
5. **Separate the two counts in the interface and the stored report:** the number of unique source identifiers, and the number of scoring hits. Label each for what it is.
6. Run the backend tests.

## Constraints

- Edit only: `backend/services/`, `backend/experiments/`, `backend/tests/`, `docs/target-intelligence/`, the interface files needed for the counter label (`frontend/components/` only if required, and say so in your report), and your report.
- Do not change the scoring formula, the weights, the cutoffs or the candidate set. Only the order of equals, and the labels.
- Do not call production or staging endpoints. Work from the stored frozen reports.
- If the recomputed metric differs from the published one, report it as it is.

## Report

The usual contract sections, with these in particular:

- the metric table before and after, for both runs;
- the tie-break rule, stated in one sentence;
- **Manuscript impact**: every sentence in `manuscript/02_implementation_methods.md`, `03_results.md` and `supp_S1_target_intelligence_prompts_and_scoring.md` that states a ranking metric or describes how candidates are ordered, quoted, with proposed replacement wording. Note that the referees also ask for the metric to be renamed to say it measures accession-set agreement against the case reference; that renaming is a manuscript change, not yours, but list where it is needed.

## Scope note from the orchestrator

Another worker is editing `backend/app.py`, `backend/services/activity_curation.py`, `dataset_curation.py`, `workspace_training_jobs.py`, `workspace_preparation.py`, the curation test files and `frontend/app/api/target-intelligence/` at the same time. Do not touch any of those. Your allowed paths list the exact files you may edit; put new tests in `backend/tests/test_target_intelligence_ranking.py` and new outputs under `backend/experiments/b3-deterministic-ranking/`.

If the backend test suite shows failures in curation or ModelBench tests, they are that worker's in-flight edits, not yours. Report them as observed and move on; do not try to fix them.
