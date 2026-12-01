# QSARify project workflow

Read [QSARify-Handoff.md](QSARify-Handoff.md) before changing deployment or hosted application settings. It identifies the web and worker Spaces, live domains, Supabase, mounted model storage, and the local Hugging Face and Cloudflare skills.

For a code change intended to go live, work in this project, run the relevant local checks, and publish the changed deployable files to staging with `deploy/huggingface/release_space.py`. Test the affected behavior on staging, then promote the same files to production and check the two public hostnames. A request limited to inspection or local work ends at that scope.

Staging and production share the QSARify Supabase project and model bucket. Use synthetic fixtures for remote tests and clean them up. The web and model-worker Spaces are separate release targets. Review compatibility across them when changing shared model code.

Use the configured credentials and Space Secrets described in the handoff. Keep secret values out of source, commits, logs, and handoff files. Use the Cloudflare skill for DNS or Worker changes because the apex Worker also serves other sites.

## Journal of Cheminformatics v4 revision (standing instructions from 1 December 2026)

These hold for every session on this project until the authors say otherwise. They survive a context compaction: read this section again rather than relying on memory of it.

**Where the work lives**

| Thing | Path |
|---|---|
| Manuscript (the live one) | `Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/` — Markdown sections in `manuscript/`, local git, never edit v3 |
| Running changelog | `.../2026-12-01_Software_Article_v4/CHANGELOG_v4.md` |
| Paper task queue | `.../2026-12-01_Software_Article_v4/revision/` (`tasks.json`, `briefs/`, `reports/`, `dispatch.py`) |
| Application task queue | `revision_app/` at this project root; the app has its own local git with no remote |
| Why this revision exists | `Paper/BioScouter_BMC_Rejection_Reference_2026-12-01/` — the sister paper's rejection, and `QSARIFY_V3_SHARED_RISK_AUDIT.md`, its 13 findings for QSARify |
| Docking and MD validation material | `.../2026-12-01_Software_Article_v4/docking_validation/`, from the read-only source `D:\AI Agents\VS Code\Bioinformatics\MyPaperDocking\` |

**How the work runs.** Through the `codex-fleet` skill: Claude writes briefs and reviews, and Codex workers do the editing, each on its own account, with disjoint file paths. Every task gets an independent cross-check by a second model before it is committed. A `PASS WITH FIXES` or `FAIL` verdict becomes a follow-up fix task (`make_fix.py`), never a direct edit by Claude.

**Two rules the authors asked for by name.**

1. **One running changelog.** Every change goes into `CHANGELOG_v4.md` as it happens, covering the manuscript and the application together. Each entry records what changed, why, the evidence (a commit or a report), and whether the paper needed a matching change: `done`, `pending` or `n/a`. Update it as each task is committed, not in a batch at the end.
2. **Code and paper stay in sync.** When application code changes something the paper describes, update the manuscript in the same stretch of work. If it cannot be written yet, mark the changelog entry `pending` and name what is owed. Do not call any part of the revision finished while an entry is still `pending`. Every worker's report ends with a "Manuscript impact" section naming the section and sentence to change.

**Author decisions already made (1 December 2026).** Do not reopen them.

- Core flows are anonymous with generous, configurable per-IP rate limits. Account-only features stay account-only.
- The full source, frontend included, is released publicly. The seven team emails and photos in `frontend/lib/constants.ts` stay in it; the team agreed.
- Live production testing is allowed, and code fixes go to production without asking again, through the staging flow above.
- The docking, 100 ns MD and MM-PBSA campaign on the five targets enters this paper. The earlier manuscript for it was never submitted and never preprinted, so no disclosure is owed.

**What this revision must not repeat.** A reviewer who cannot use the hosted system; a manuscript that reads as a specification or a development log; claims the archived evidence does not support; tables, figures or additional files that the text never cites; explanations that stay in the response letter instead of reaching the reader. Report scientific findings as they are: the held-out calibration score is inflated by paired-question overlap, and the frozen-source benchmark carries a circularity risk. Both are stated in the paper and stay stated.
