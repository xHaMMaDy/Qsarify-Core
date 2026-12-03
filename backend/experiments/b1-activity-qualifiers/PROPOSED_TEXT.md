# B1 activity qualifier manuscript wording

## Implementation and methods

**Bioactivity Collection and Chemical Curation.** “We grouped measurements by target and RDKit-curated canonical SMILES. At the benchmark cutoff of 10,000 nM, `=` and `~` supplied point values, `>` and `>=` bounds at or above the cutoff supported Inactive, and `<` and `<=` bounds at or below the cutoff supported Active. Groups with conflicting or exclusively inconclusive evidence were excluded. Only point measurements entered the median. Groups supported solely by decisive bounds received a class with no point estimate.”

**Application wording after staging verification.** “Data Collection reports curated compounds with their source relation qualifiers and exclusion counts. Background collection preserves raw assay rows. ModelBench accepts CSV and Excel inputs with SMILES and either measured activities or explicit Active and Inactive labels. It reads target identifiers as text and groups by protein and curated canonical SMILES before optional target encoding. Study curation and training group observations by the owning Study target and curated canonical SMILES while preserving source identifiers in the curated records. Study curation uses the saved cutoff for observations without a cutoff and retains valid standalone pIC50 values for regression preparation. Curated groups preserve measured provenance and explicit class evidence separately, so both contribute to agreement checks when the records are reimported. Groups with opposing labels are excluded. Run summaries record exclusions after combining training datasets. Workspace training rejects incompatible known endpoints within one response, including endpoint types recorded in the configuration of a contributing class-only dataset. Assay comparability still requires expert assessment.”

## Results and reproducibility

**Abstract, ModelBench results and Conclusions.** “Across three scaffold-disjoint splits, pooled random forest balanced accuracy was 0.718 ± 0.004 (mean ± sample SD), compared with 0.500 for the majority-class baseline. In retrospective BindingDB testing, balanced accuracy ranged from 0.517 to 0.562 across the four targets with both classes represented.”

**Table 3.** “Of 42,374 input rows, 42,197 passed the activity and structure filters. Qualifier-aware aggregation retained 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups. Random forest achieved balanced accuracy of 0.718 ± 0.004 and MCC of 0.532 ± 0.010.” Use the verified Table 3 cells and regenerate Figure 4 from `benchmark-repeated-scaffold/repeated_summary.json`.

**Table 4.** “Table 4 reports retrospective BindingDB performance for the refitted target-specific models. Agreement-based aggregation retained 309 external target–compound groups, including 146 Active groups. VISFATIN contributed six Active groups.” Use the verified Table 4 values and intervals in `bindingdb/target_model_evidence.json`.

**Cross-target stress test and Supplementary Table S2.** “The archived leave-one-target-out stress test used the original numeric-median labels.” Identify the corresponding label policy for the archived sensitivity and permutation analyses. Retain the original provenance of the bundled predictor and docking-linked comparisons.

**Additional file 1, reproducibility map.** “We joined the original pooled input to the ChEMBL provenance archive by target and activity ID. The reconstructed input has SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. It retains the original class and pIC50 columns for reconciliation. The corrected benchmark recalculates the response from measurements and qualifiers.”
