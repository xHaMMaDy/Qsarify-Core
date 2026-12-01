# Benchmark starter cases

`benchmark_cases.starter.csv` contains 20 source-backed starter cases for
Target Intelligence evaluation. Every row is deliberately marked
`starter_pending_expert_review`; it is not a published gold set and must not be
used to claim scientific validity.

The cases cover Alzheimer disease, Parkinson disease, breast cancer, rheumatoid
arthritis, non-small-cell lung cancer, type 2 diabetes, multiple sclerosis,
colorectal cancer, Crohn disease, ulcerative colitis, asthma, and psoriasis.
Expected targets are normalized human UniProt accessions, while evidence is
linked to PubMed records. Target lists are expected inclusions, not claims of
exhaustiveness.

Before publishing the benchmark, an expert should verify:

- species and disease context;
- whether each target is a human protein target rather than only a biomarker or
  genomic alteration;
- the expected-target inclusion/exclusion rule;
- ChEMBL target mappings and endpoint compatibility;
- source IDs, target normalization, and ranking expectations;
- whether each question should test biological relevance, evidence quality,
  QSAR readiness, or all three.

The benchmark runner must treat these rows as proposed until an expert-reviewed
version is frozen with review metadata and a version identifier.
