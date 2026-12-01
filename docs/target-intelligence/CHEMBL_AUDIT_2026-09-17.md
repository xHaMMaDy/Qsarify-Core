# ChEMBL Mapping and Endpoint Audit — 2026-09-17

## Scope and method

The corrected Target Intelligence candidate and companion modality map were checked against the ChEMBL API on 2026-09-17. For each UniProt accession, the first human `SINGLE PROTEIN` target mapping was selected. Activity totals were queried by `standard_type` for IC50, Ki, Kd, and EC50. These are ChEMBL data-availability counts, not curated assay-quality or model-performance results.

API base: `https://www.ebi.ac.uk/chembl/api/data/`  
Audit timestamp: 2026-09-17 (Africa/Cairo execution environment)

## Mapping result

All 33 modality-map entries returned a human single-protein ChEMBL mapping. No mapping request errored and no entry lacked a mapping.

## Per-target activity counts

| Gene | UniProt | ChEMBL target | IC50 | Ki | Kd | EC50 |
|---|---|---:|---:|---:|---:|---:|
| BACE1 | P56817 | CHEMBL4822 | 13777 | 2594 | 92 | 313 |
| ACHE | P22303 | CHEMBL220 | 10079 | 1970 | 296 | 63 |
| GSK3B | P49841 | CHEMBL262 | 5116 | 1829 | 484 | 2941 |
| LRRK2 | Q5S007 | CHEMBL1075104 | 6781 | 1138 | 155 | 230 |
| EGFR | P00533 | CHEMBL203 | 26600 | 2172 | 1889 | 429 |
| ALK | Q9UM73 | CHEMBL4247 | 4409 | 946 | 215 | 9 |
| ROS1 | P08922 | CHEMBL5568 | 434 | 537 | 137 | 1 |
| KRAS | P01116 | CHEMBL2189121 | 5903 | 43 | 348 | 22 |
| BRAF | P15056 | CHEMBL5145 | 11017 | 47 | 1483 | 186 |
| MET | P08581 | CHEMBL3717 | 8498 | 1402 | 600 | 112 |
| RET | P07949 | CHEMBL2041 | 25354 | 749 | 693 | 7 |
| ERBB2 | P04626 | CHEMBL1824 | 5265 | 1473 | 194 | 35 |
| PIK3CA | P42336 | CHEMBL4005 | 10031 | 1559 | 979 | 122 |
| ESR1 | P03372 | CHEMBL206 | 7699 | 1739 | 60 | 1491 |
| DPP4 | P27487 | CHEMBL284 | 5818 | 709 | 26 | 4 |
| SLC5A2 | P31639 | CHEMBL3884 | 2323 | 33 | 0 | 207 |
| PPARG | P37231 | CHEMBL235 | 2356 | 649 | 106 | 5448 |
| S1PR1 | P21453 | CHEMBL4333 | 1814 | 146 | 9 | 3608 |
| TYK2 | P29597 | CHEMBL3553 | 6381 | 2746 | 7833 | 304 |
| GLP1R | P43220 | CHEMBL1784 | 350 | 63 | 20 | 2365 |
| GBA1 | P04062 | CHEMBL2179 | 1039 | 292 | 21 | 271 |
| ITGA4 | P13612 | CHEMBL278 | 223 | 0 | 0 | 19 |
| MS4A1 | P11836 | CHEMBL2058 | 0 | 0 | 0 | 0 |
| CD52 | P31358 | CHEMBL1912 | 0 | 0 | 0 | 0 |
| IL6R | P08887 | CHEMBL2364155 | 0 | 0 | 0 | 0 |
| TNFRSF1A | P19438 | CHEMBL3378 | 128 | 0 | 4 | 1 |
| IL5 | P05113 | CHEMBL1169600 | 3 | 0 | 0 | 0 |
| IL5RA | Q01344 | CHEMBL3580483 | 0 | 0 | 0 | 0 |
| IL4R | P24394 | CHEMBL3580490 | 0 | 0 | 0 | 0 |
| TSLP | Q969D9 | CHEMBL3712931 | 0 | 0 | 52 | 0 |
| TNF | P01375 | CHEMBL1825 | 1616 | 288 | 107 | 1065 |
| BRCA1 | P38398 | CHEMBL5990 | 15911 | 0 | 0 | 0 |
| APC | P25054 | CHEMBL3233 | 107 | 0 | 0 | 0 |

## Interpretation and freeze boundary

- 33/33 target identifiers mapped successfully to human single-protein ChEMBL targets.
- The small-molecule stratum has nonzero activity records, but endpoint counts alone do not establish assay comparability, unit consistency, potency quality, or suitability for a particular QSAR task.
- MS4A1, CD52, IL6R, IL5RA, and IL4R have zero records for these four endpoint filters; TSLP has Kd records but remains biologic/antibody-only. These entries remain biologic-stratum biology targets and must not be pooled into small-molecule QSAR training.
- IL5 has only three IC50 records and remains unready/biologic-only pending assay inspection.
- BRCA1 and APC are retained only as audit-map biomarker/stratifier entries and remain excluded from the QSAR pool.
- This audit does not inspect every assay record, standard unit, relation operator, species/construct, assay format, or duplicate aggregation. A final endpoint-compatibility audit still requires the frozen collection policy to be applied to the retrieved activity records.

## Decision

Mapping gate: **passed**.  
Activity-availability gate: **recorded**.  
Full endpoint-compatibility gate: **not yet passed**.  
Benchmark freeze: **not yet authorized**.

The follow-up IC50-in-nM relation audit is recorded in `CHEMBL_RECORD_LEVEL_AUDIT_2026-09-17.md`.
