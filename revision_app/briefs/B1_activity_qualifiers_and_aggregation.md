# B1_activity_qualifiers_and_aggregation: censored measurements must not become active labels

## Why this task exists

Four independent referees reviewed the Journal of Cheminformatics manuscript on 3 December 2026. Read `Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/reviews/synthesis/2026-12-03_round1_synthesis.md`, findings 1 and 4, before you start. The full reports are in `reviews/reviewer-1_evaluation/` and `reviews/reviewer-4_editor/` (read-only).

Two defects in how activity data becomes training labels:

1. **Censored values are read as numbers.** ChEMBL records a qualifier in `standard_relation`. A measurement recorded as `> 10000 nM` means "no activity was detected up to 10,000 nM", but the pipeline keeps only `standard_value` and so reads it as the number 10,000, which passes the project's own `<= 10000 nM` active rule.
   - Reviewer 4, running the project's curation code with the archived RDKit, reproduced the published 42,199 retained rows, 31,193 groups and 24,560 active labels exactly, and then found **1,009 active-labelled groups in which every contributing measurement implies an IC50 above 10,000 nM**.
   - Independently confirmed on `experiments/case-study-2026-08-21/chembl-rich/case_study_all_targets_provenance.csv`: of 5,265 positive measurements with a strict `>` qualifier, 3,455 are above 10,000 nM; grouping by target and molecule, 3,080 groups contain no measurement that could make the compound active.
2. **Non-positive and missing activities become negatives.** The backend assigns `Inactive` where activity is missing or non-positive. An unusable measurement is not evidence of inactivity, and it ends up as a training negative.
3. **One name, three aggregation rules.** The browser's `getUniqueCompounds` keeps the **minimum** value per `molecule_chembl_id`; the benchmark takes the **median** per target and curated canonical SMILES; the background workspace collector stores merged activity rows. Reviewer 2 found 170 of 31,634 groups that are active by minimum and inactive by median at the same 10,000 nM cutoff. The browser's own rule is task B2; here, settle the backend and the benchmark.

## What to do

1. **Carry the qualifier through.** Make `standard_relation` (or the equivalent field the collection path receives) a first-class column from the ChEMBL response through collection, storage, curation and export. Do not drop it on the way.
2. **Decide and implement a qualifier policy**, and make it explicit in code and in the stored dataset metadata:
   - a strict `>` or `>=` measurement is an upper-bound-free observation: it can support an **inactive** label when the bound is at or above the cutoff, and it can never on its own support an **active** label;
   - a strict `<` or `<=` measurement is the mirror case;
   - `=` and `~` are usable as numbers;
   - where a compound's measurements disagree after this rule, prefer excluding it from training over guessing, and record why.
   Implement exactly one rule, in one place, used by every route. Name the policy in the dataset metadata so a saved dataset says how it was built.
3. **Stop labelling missing or non-positive activity as inactive.** Drop those rows from training data, and count them in the curation summary.
4. **One aggregation rule.** Choose a single documented rule for collapsing several measurements of one compound at one target (state the grouping key, the statistic, and the qualifier handling), use it in `backend/` and in `backend/experiments/`, and record it in the dataset metadata. If the browser must keep a different display behaviour, that is task B2's problem; your job is that the stored and benchmarked dataset has one defined meaning.
5. **Re-run the affected evaluations** with the corrected labels, writing the new outputs beside the old ones rather than overwriting them: the repeated scaffold-disjoint benchmark (seeds 13, 42 and 77) and the retrospective BindingDB evaluation. Keep every existing control: the scaffold-overlap check, the majority-class baseline, the per-seed manifests.
6. **Report the before-and-after numbers in a table**: retained rows, groups, active and inactive counts, how many labels changed, and every metric in the manuscript's Tables 3 and 4 before and after. This table is what the manuscript edit will be built from, so give it exactly.
7. **Tests.** Add unit tests for the qualifier policy (each relation, a mixed-measurement compound, a missing value, a non-positive value) and for the aggregation rule. Run the backend test suite.

## Constraints

- Edit only: `backend/services/`, `backend/experiments/`, `backend/tests/`, `docs/target-intelligence/`, and your report.
- Do not touch `frontend/` (task B2 holds it) and do not touch the archived evidence folders under `Paper/` or `experiments/` — read them, and write new outputs under `backend/experiments/` or `docs/target-intelligence/`.
- Do not call production or staging endpoints, and do not start jobs on qsarify.com. Work from the archived snapshots for the re-runs.
- Do not change the cutoff, the split protocol, the seeds or the model hyperparameters. Only the labels and the aggregation change.
- If a corrected metric comes out worse, report it as it is. Never tune anything to protect a published number.

## Report

The usual contract sections, with these in particular:

- the before-and-after table from step 6;
- the qualifier policy as implemented, stated in one paragraph a referee could check;
- **Manuscript impact**: every sentence in `manuscript/00_front_abstract.md`, `02_implementation_methods.md`, `03_results.md`, `04_discussion_conclusion.md` and the supplements that states a number or a rule you changed. Quote each sentence and propose replacement wording. The abstract's balanced accuracy and Table 3 are certainly affected.
