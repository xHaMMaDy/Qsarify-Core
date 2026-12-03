# A3_scoring_crash_and_examples: fix the Target Intelligence scoring crash and the remaining wrong example data

Two unrelated defects found while revising the paper. Both are visible to a reviewer.

## 1. ZeroDivisionError in Target Intelligence composite scoring

When the biological-relevance and evidence-quality weights are both zero, so that all weight sits on QSAR readiness, and ChEMBL is unavailable, the composite-score calculation divides by zero and the request fails. The weight rescaling assumes a positive sum. This was reproduced during the manuscript work; see `D:\AI Agents\VS Code\Qsarify.com\Paper\Journal Submissions\Journal of Cheminformatics\2026-12-01_Software_Article_v4\manuscript\supp_S1_target_intelligence_prompts_and_scoring.md` under "Deterministic scores and flags", and find the code in `backend/`.

Make the behaviour defined and deliberate: when the usable weights sum to zero, return a result that says the composite score is unavailable, with the reason, rather than raising. Keep every other weighting unchanged. Add a regression test for the 0/0/1 weighting with ChEMBL enrichment unavailable, and one for the normal path.

## 2. Wrong example compounds in the UI

`revision_app/reports/` records that a stale shared compound list and the Model Playground salicylic-acid example are wrong; the A1 work corrected the AD Predict and Data Collection examples but not these. Find every remaining hardcoded example compound in the frontend, and check each name against the PubChem canonical SMILES before changing it. Correct the name or the SMILES so that each pair matches, and say in your report which ones you changed and which you verified as already correct.

Do not change the anonymous-access behaviour or the rate limits; those were settled in A1.
