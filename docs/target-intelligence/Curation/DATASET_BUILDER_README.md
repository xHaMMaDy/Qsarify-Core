# Final Dataset Builder Output Requirement

The current ChEMBL record manifest is a per-target summary and is not itself the final training dataset. A final builder run must retrieve the frozen records, apply the curation policy row-by-row, and emit:

- retained dataset rows;
- excluded rows with one or more explicit exclusion reasons;
- exact counts by target and reason;
- overlap-aware exclusion accounting;
- relation/operator counts;
- assay/BAO/species/construct annotations;
- duplicate aggregation results;
- retained unique compounds and valid structures;
- pIC50 and activity-class outputs computed after curation;
- immutable input and output checksums.

## Mandatory reconciliation

The current manifest contains 263 records with `standard_flag=0`. Any builder output reporting a different count must identify the exact rows responsible for the difference. The prior summary value of 327 was incorrect and has been corrected to 263.

## Freeze rule

Do not freeze `ti-benchmark-v1-frozen` or run Target Intelligence performance metrics until this row-level output exists and the reviewer confirms it.
