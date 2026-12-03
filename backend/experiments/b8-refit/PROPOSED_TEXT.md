# B8 manuscript wording

## Implementation and methods

In `02_implementation_methods.md`, under **AD Predict and Model Playground**, after the sentence listing the five supported targets, add the following after verified promotion.

> The bundled 200-tree random forest was fitted with seed 42 to all 30,359 target–compound groups retained at the 10,000 nM cutoff, comprising 22,903 Active and 7,456 Inactive groups.

## Results

In `03_results.md`, under **Applicability-domain coverage**, retain the historical 0.618–0.964 coverage sentence and add the following.

> With qualifier-aware labels, seed-42 in-domain coverage ranged from 460/940 (0.489) for COX-2 to 1,097/1,108 (0.990) for VISFATIN. Each diagnostic used the corresponding target’s training partition as its reference set.

## Discussion

In `04_discussion_conclusion.md`, under **Discussion**, replace “Its calibration has not been evaluated.”

> Independent calibration of the full-data AD Predict forest’s maximum class probability has not been evaluated.

Attribute the Table 3 balanced accuracy to the forests fitted separately within the scaffold splits.

## Availability and requirements

In `05_declarations.md`, retain “Anonymous ChEMBL collection streaming and single-compound prediction were verified on both hostnames on 1 December 2026.” The early December 1 test failed. After production release `ac038a8`, anonymous prediction and ChEMBL streaming were verified on both hostnames later that day. Record the candidate’s release check separately. Once the refit is released and archived, add its training-input and model checksums to the reproducibility map. [Changelog entries 46–47](<../../../Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/CHANGELOG_v4.md#L122>)

---

## Orchestrator correction, 3 December 2026 — read before lifting the Results wording

The Results wording above must **not** be used as written. It places the archived 0.618–0.964 range beside the new 0.489–0.990 range with no statement that they come from different held-out partitions, which invites exactly the comparison the revision's honesty rule forbids.

The two numbers are not comparable. The same seed over a dataset of 30,359 rather than 31,193 groups produces a different scaffold partition, and the per-target held-out sets changed size: COX-2 783 → 940 compounds, VISFATIN 905 → 1,108, AChE 1,213 → 1,165, BACE1 1,723 → 1,596, MAO-B 1,103 → 1,070. COX-2's apparent fall from 0.618 to 0.489 sits on a held-out set 20% larger, not on a worse model.

The only paired evidence available points the other way: the same 309 BindingDB queries scored against both artefacts gave identical in-domain fractions on all five targets, with a single flag moving from borderline to out of domain.

Any Results sentence must state that the partition changed with the dataset, or give the paired BindingDB result instead. This file's Methods, Discussion and Declarations wording is unaffected.
