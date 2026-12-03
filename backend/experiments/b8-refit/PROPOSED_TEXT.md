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
