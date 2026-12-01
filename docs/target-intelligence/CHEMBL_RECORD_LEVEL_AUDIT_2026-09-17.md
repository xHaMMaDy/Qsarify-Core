# ChEMBL Record-Level Endpoint Audit — 2026-09-17

## Policy checked

The current QSARify collection policy requests `standard_type=IC50` and `standard_units=nM`. This audit queried ChEMBL counts for IC50 records with nM units and grouped the returned records by relation operator. It covers the 21 targets currently classified in the small-molecule stratum.

## Results

| Gene | ChEMBL | IC50 nM | `=` | `<` | `>` | `<=` | `>=` |
|---|---:|---:|---:|---:|---:|---:|---:|
| BACE1 | CHEMBL4822 | 13614 | 12911 | 100 | 603 | 0 | 0 |
| ACHE | CHEMBL220 | 8723 | 7827 | 12 | 859 | 0 | 0 |
| GSK3B | CHEMBL262 | 4999 | 4049 | 42 | 892 | 4 | 6 |
| LRRK2 | CHEMBL1075104 | 6711 | 4482 | 1648 | 576 | 4 | 0 |
| EGFR | CHEMBL203 | 25244 | 19646 | 2067 | 3285 | 87 | 8 |
| ALK | CHEMBL4247 | 4305 | 3803 | 208 | 292 | 2 | 0 |
| ROS1 | CHEMBL5568 | 420 | 362 | 15 | 43 | 0 | 0 |
| KRAS | CHEMBL2189121 | 5881 | 4781 | 157 | 856 | 87 | 0 |
| BRAF | CHEMBL5145 | 10831 | 9105 | 1008 | 550 | 114 | 54 |
| MET | CHEMBL3717 | 8312 | 6721 | 874 | 716 | 0 | 1 |
| RET | CHEMBL2041 | 25332 | 24483 | 528 | 310 | 7 | 4 |
| ERBB2 | CHEMBL1824 | 4311 | 3384 | 481 | 392 | 26 | 4 |
| PIK3CA | CHEMBL4005 | 9852 | 7977 | 629 | 1173 | 55 | 17 |
| ESR1 | CHEMBL206 | 6697 | 5953 | 84 | 589 | 5 | 0 |
| DPP4 | CHEMBL284 | 5692 | 4896 | 54 | 732 | 0 | 1 |
| SLC5A2 | CHEMBL3884 | 2306 | 2104 | 152 | 50 | 0 | 0 |
| PPARG | CHEMBL235 | 2277 | 1979 | 22 | 238 | 0 | 0 |
| S1PR1 | CHEMBL4333 | 1811 | 1374 | 120 | 317 | 0 | 0 |
| TYK2 | CHEMBL3553 | 6293 | 5491 | 180 | 600 | 21 | 1 |
| GLP1R | CHEMBL1784 | 343 | 273 | 0 | 70 | 0 | 0 |
| GBA1 | CHEMBL2179 | 1011 | 935 | 0 | 76 | 0 | 0 |

## Findings

- All 21 small-molecule targets have at least one IC50-in-nM record.
- All 21 have at least one equality-relation IC50-in-nM record.
- Relation operators other than equality are retained in the source audit and are not silently converted to equality.
- This confirms availability under the current collection policy, not assay comparability.

## Remaining checks before freeze

The following require retrieving and inspecting the actual records under the frozen collection policy: exact unit and value validity, assay type and biochemical/cell context, species and construct, data-validity comments, duplicate aggregation, molecule structure availability, endpoint semantics, and whether relation operators are handled according to the training contract. These checks must produce a versioned record-level manifest before benchmark freeze.

## Decision

IC50-in-nM availability: **passed for 21/21 small-molecule targets**.  
Record-level compatibility: **partially audited; not passed**.  
Benchmark freeze: **not yet authorized**.
