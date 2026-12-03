# B4_release_parity_audit: what the published release can and cannot run

## Why this task exists

Four independent referees reviewed the Journal of Cheminformatics manuscript on 3 December 2026. Read `Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/reviews/synthesis/2026-12-03_round1_synthesis.md`, findings 2, 3 and 6, and the detail in `reviews/reviewer-2_software-usability/` (read-only). All three referees who looked at the software said the same thing: the citation leads a reader to a release that cannot run what the paper describes. This blocks publication.

Specifically:

1. The public tag `v0.1.0-rc.2` (commit `939b595`) excludes the frontend, the model binaries and the complete base database schema.
2. Its scientific code differs from the deployed code. When ChEMBL is unavailable, the tagged version divides by the sum of the two remaining weights, while the working source returns the explained null composite that the Methods describe. A referee following the correct citation therefore observes different behaviour from the one the paper claims. (Task A3 fixed this in the working tree; the published tag predates it.)
3. The reproducibility map points to inputs outside the tagged release, and to a supplementary PDF and a per-case CSV that the referee could not find at the stated paths. One named Additional file 4 PDF is absent from the v4 tree.

The authors have already decided to release the full source including the frontend. This task is the **audit and preparation**, not the publishing: you establish exactly what is missing, what is reproducible from what, and what a clean install does. The orchestrator publishes.

## What to do

1. **Parity table.** For every component the manuscript describes (frontend application, Flask backend, model worker, bundled estimator and scaler, reference fingerprints, database schema and migrations, benchmark inputs, evaluation scripts, API specification), state: is it in the published tag; is it in the working tree; is it in `release_prep/`; and what a reader currently gets. Use the existing inventories in `release_prep/` (`FRONTEND_INVENTORY.md`, `PROPOSED_REPO_LAYOUT.md`, `SECRET_SCAN.md`, `BUILD_CHECK.md`) and extend them.
2. **Behaviour diff.** Identify every place where the published tag's scientific behaviour differs from the working tree's, not only the scoring case already known. Compare `backend/services/` and `backend/experiments/` between the tag and the working tree and list each difference that could change a reported number or a described behaviour.
3. **Clean-install test.** From the current working tree, in a scratch directory outside the repository, follow the published instructions as a reader would: install dependencies from the locks, bootstrap a fresh database from the migrations, and run the test suite. Record every step that fails or needs knowledge not in the instructions. Write the corrected instructions.
4. **Bundled artefacts.** Establish whether the estimator, scaler and reference fingerprints the deployed service uses can be regenerated from released code and released data. If they cannot, say exactly what is missing and what would have to be added for a reader to obtain an equivalent model.
5. **Evidence package manifest.** List every file the manuscript's reproducibility map cites, with: does it exist, where, is it rights-cleared for redistribution, and which reported number depends on it. Flag each file that is cited but absent, and each that exists but cannot be redistributed, with the reason.
6. **Secret scan** over everything you propose for release, including the frontend. Report findings as paths and categories only. Never print a secret value.
7. **Do not publish anything.** No push, no release, no tag, no Zenodo deposit.

## Constraints

- Edit only: `release_prep/`, and your report. Everything else is read-only for you, including `backend/` and `frontend/` (tasks B1 and B2 hold them).
- Do not modify `.env*` files other than `.env.example`, and never open `credentials/`.
- Do not call production or staging endpoints, and create no account.
- A clean-install test runs locally in a scratch directory. Do not deploy.

## Report

The usual contract sections, with these in particular:

- the parity table from step 1;
- the behaviour diff from step 2, one row per difference;
- the clean-install transcript summary: which steps worked, which failed, and the corrected instructions;
- the evidence-package manifest from step 5;
- **Manuscript impact**: the sentences in `manuscript/05_declarations.md` (Availability and requirements, Availability of data and materials, Additional files) and `supp_S2_reproducibility_map.md` that are now wrong or unverifiable, quoted, with proposed replacement wording. Include the missing Additional file 4.
