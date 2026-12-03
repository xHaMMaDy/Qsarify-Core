# B1 activity qualifier follow-up

## Scientific evidence

The corrected scientific tables are archived under `benchmark-repeated-scaffold/` (Table 3) and `bindingdb/` (Table 4). See `label_reconciliation.json` for the input hashes and before-and-after group counts. The archived corrected runs used a 10,000 nM cutoff. The follow-up verifies saved cutoffs, target identity, endpoint compatibility and agreement across measured and class-only inputs.

The follow-up reran reconciliation with RDKit 2026.03.1, pandas 3.0.3, NumPy 2.4.4 and scikit-learn 1.8.0. All three input hashes, the reconstructed pooled digest, and every archived audit and label transition matched. The pooled reconciliation records 1,011 Active-to-Inactive changes and 834 exclusions. An earlier run with the default local package versions retained six additional Active groups under both policies in the pooled and ChEMBL training inputs. Tables 3 and 4 retain their archived model evaluations.

| Pooled ChEMBL labels | Count |
|---|---:|
| Target–compound groups before → after | 31,193 → 30,359 |
| Active → Inactive | 1,011 |
| Active → Excluded | 646 |
| Inactive → Excluded | 188 |
| Total exclusions | 834 |

`pooled_with_relations.csv` is the reconstructed **raw benchmark input**. Its `bioactivity_class` and `pIC50` columns are legacy values retained for reconciliation. They include 1,130 rows reported as `> 10000 nM` still labelled Active with populated `pIC50`, and 55 rows with missing or non-positive values still labelled Inactive. Training on this file requires rerunning activity curation on `standard_value`, `standard_relation` and the source fields. A training-ready export has one row per retained group, recomputed classes, a point estimate where supported, and the source measurements for reimport.

The archived sensitivity, response permutation, cross-target, bundled-predictor and docking-linked results retain their original analysis provenance. Figure 4 still needs regeneration from the corrected seed summary.

## Application evidence

The local six-row Flask fixture produced CCO Inactive and CCN Active, both with null `pIC50`. The audit recorded one conflicting group, one missing activity and one non-positive activity. The background collector retained all six raw observations. The local browser stream regression confirmed that the Data Collection results route preserves the complete terminal frame, including the audit. The local CSV suite also passed. The staging stream, download and Study collection check is pending.

ModelBench generated the same two feature records from measured uploads with classes omitted or deliberately set to the wrong values. The standalone class-only control retained its supplied labels. CCO measurements of 100 nM for T1 and 25 nM for T2 produced two Active feature rows. Changing T2 to 20,000 nM produced one Active and one Inactive row. Both cases retained two rows with target encoding enabled and disabled, including when the two identifiers were `00123` and `123`. With measured `CCO,123,25,=` in a CSV or Excel file and explicit Inactive `C(C)O,123` in a separate CSV, the audit counted one conflict involving two observations. The unrelated Active `CCN,T2` was the only feature row.

The Study `/curate` proxy forwarded `collection_config.threshold_nm` to Flask. The local `/curate` and `/prepare` regression persisted two Inactive records for `CCO > 500` and `CCN = 750` and reported `label_counts = {"0": 2}`. Offline reimport recorded the saved 500 nM cutoff in the manifest. The explicit 10,000 nM override was also recorded. Job regressions rejected a measured Ki dataset paired with measured IC50 or with class-only IC50 specified in `collection_config.activity_type`, before feature generation.

Study curation and training use the owning Study target even when only one source row includes a UniProt ID. The partially annotated fixture excluded one contradictory CCO group with two observations. Curation, classification preparation and the training loader retained one Active CCN. A separate two-dataset fixture persisted the conflict audit under `result_summary.activity_curation`, including when all groups were excluded and the run failed. Regression preparation retained measured CCO with pIC50 7.0 and standalone CCN with pIC50 6.0.

### Study route matrix follow-up

| Study route | Agreement and exclusion before features | Retained responses |
|---|---|---|
| Curate → prepare | Measured Active CCO and explicit Inactive OCC produce one two-observation conflict. A standalone OCC response at pIC50 5.5 for the same target is also excluded. A row with contradictory class fields returns HTTP 400 before curation or features. | The conflict fixture retains CCN at 6.0. Active CCO at 6.75 with legacy `label=1`, Active OCC at 6.25 and standalone CCN at 6.0 yield three prepared responses, one collapsed group and zero excluded observations in either order. |
| Classification training | Rechecking raw observations across two datasets excludes CCO and records one three-observation conflict. A stored row with explicit Inactive and legacy `label=1` instead fails input validation before training in either input order, through both the raw and curated-only paths. | The two-dataset conflict fixture supplies regression-only controls. The contradictory-field fixture creates no artifacts and reports the contradictory fields in the run error. |
| Regression training | The same two saved datasets exclude CCO and report one conflict covering three observations. The standalone OCC response in the single-dataset conflict fixture is also excluded. | The two-dataset random-forest run reaches `ready_for_review` with one record in each partition. The agreeing legacy-alias fixture yields `[6.25, 6.75, 6.0]` in both orders from raw observations, new curated records and a prior curated record with a representative alias. |

Dataset ingress converts supported aliases into `bioactivity_class` or `pIC50` and records the count in `legacy_label_aliases_normalized`. Study curation, preparation, raw training and curated-only training reject bare `label=0` and `label=1` when the record has no explicit class or response. Providing an agreeing explicit `pIC50` preserves each binary response in both row orders. An outer alias that conflicts with a stored class or response fails validation before features. For a rejected group with two stored class observations and one unrelated valid control, preparation reports 3 input observations, 2 exclusions and 1 prepared record in either order, including when the evidence list is JSON-encoded.

The ModelBench CSV fixture previews explicit classes and reports two conversions after processing in both orders. Contradictory aliases return HTTP 400 during upload. Offline benchmark reimport validates aliases before splitting measured and class-only records, removes accepted aliases and records their count. The offline CSV classification schema supports binary class aliases. Saved workspace JSON uses the explicit fields and stored evidence for binary aliases.

The mixed-source CCO export retains the 750 nM source in `activity_measurements` and the explicit Active label in `activity_class_evidence`. At 500 nM, raw and reimported records both excluded one group with two conflicting observations. This held for the `=` measurement and for a `>` bound that was inconclusive at export time. The local tests checked curated JSON, JSON-encoded CSV fields and the offline benchmark loader. For flat ModelBench uploads, class-only data are supplied in a separate file. Empty values in a measured file are handled as missing measurements.
