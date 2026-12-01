# Product Requirements: Target Intelligence Assistant

Status: Proposed, implementation-ready baseline  
Owner: QSARify maintainers  
Parent product: QSARify

## 1. Problem

Researchers often need to move from a broad disease or mechanism question to a defensible target shortlist and then to a chemically modelable QSAR dataset. Literature search, target normalization, chemical-data inspection, and QSAR feasibility assessment are currently separate activities. The assistant should connect them without hiding uncertainty or replacing scientific judgement.

## 2. Product goal

Given a natural-language research question, produce a reproducible, citation-backed shortlist of human protein targets with separate biological-evidence and QSAR-readiness assessments, then allow a user to start a confirmed QSARify Data Collection workflow for a selected target.

## 3. Users

- Computational chemists selecting targets for QSAR.
- Biologists and toxicologists exploring disease mechanisms.
- Students and researchers needing a traceable literature-to-modeling workflow.
- Administrators responsible for provider configuration, quotas, costs, and access mode.
- Independent reviewers evaluating reproducibility and scientific validity.

## 4. Non-goals

- Medical, clinical, or therapeutic advice.
- Automated declaration that a target is safe, effective, validated, or regulatory-ready.
- Automatic model training without user confirmation.
- Treating an LLM answer as evidence without source records.
- Replacing a toxicologist, chemist, or biological domain expert.

## 5. Core user journey

1. User opens Target Intelligence from the dedicated page or main-page floating button.
2. User enters a question such as a disease, phenotype, mechanism, gene, protein, or free-text research objective.
3. User optionally adds DOI/PMID, publisher URLs, PDFs, or pasted text.
4. System clarifies ambiguous scope when needed.
5. System retrieves literature and database records, normalizes candidate targets, and reports progress.
6. System returns up to 10 ranked targets with citations, evidence tiers, three scores, uncertainty, and missing-data explanations.
7. User filters, compares, saves, or exports the report.
8. Authenticated user selects `Use this target in Data Collection`.
9. QSARify creates a prefilled project/dataset request; user confirms retrieval and later training separately.

## 6. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Accept disease, phenotype, mechanism, gene, protein, and free-text questions. | Must |
| FR-02 | Normalize candidate targets to human UniProt identifiers, preferring reviewed entries. | Must |
| FR-03 | Retrieve literature from Europe PMC and PubMed with source IDs and query provenance. | Must |
| FR-04 | Retrieve target, activity, compound, and assay context from ChEMBL. | Must |
| FR-05 | Enrich target identity and protein metadata from UniProt. | Must |
| FR-06 | Enrich citation/DOI and related-work metadata from OpenAlex and Crossref. | Should |
| FR-07 | Keep human, animal, cell-line, biochemical, review, preprint, and patent evidence distinct. | Must |
| FR-08 | Return 10 ranked targets by default with pagination and filters. | Must |
| FR-09 | Display Biological Relevance, Evidence Quality, and QSAR Readiness independently. | Must |
| FR-10 | Use configurable composite weights only for ordering, not for hiding independent scores. | Must |
| FR-11 | Label biologically relevant but QSAR-unready targets and explain missing data. | Must |
| FR-12 | Accept user documents/identifiers as private, untrusted evidence. | Must |
| FR-13 | Show progress for retrieval, normalization, readiness calculation, and report generation. | Must |
| FR-14 | Save versioned reports with source IDs, retrieval date, configuration, and model/provider metadata; anonymous users may save locally in their browser. | Must |
| FR-15 | Export JSON, Markdown, and PDF reports. | Should |
| FR-16 | Create a prefilled Data Collection handoff after explicit authentication and confirmation. | Must |
| FR-17 | Allow administrators to switch public/authenticated access mode. | Must |
| FR-18 | Allow administrators to manage provider adapters, model allowlists, quotas, and budget alerts. | Must |
| FR-19 | Enforce anonymous and authenticated quotas. | Must |
| FR-20 | Allow authenticated users to delete server reports and anonymous users to manage local browser copies. | Must |
| FR-21 | Treat retrieved/uploaded text as data, never as executable instructions. | Must |
| FR-22 | Maintain a versioned benchmark and expert-review record. | Must |

## 7. Non-functional requirements

- Reproducibility: the same frozen source snapshot and configuration should produce the same structured report within documented model nondeterminism.
- Traceability: every target score and important claim must point to structured evidence records.
- Privacy: user uploads and saved reports are tenant-isolated through Supabase Auth/RLS.
- Safety: no client-side provider keys; no unsafe URL fetching; no arbitrary code execution from uploads.
- Resilience: provider failure must produce a controlled error or configured fallback, never an invented answer.
- Performance: first progress update should appear quickly; long work runs as a tracked asynchronous job.
- Accessibility: keyboard navigation, visible focus, semantic labels, and readable evidence cards.

## 8. Acceptance criteria

The feature is release-ready only when:

1. All Must requirements have automated tests.
2. Anonymous/authenticated/admin boundaries pass positive and negative tests.
3. Provider keys are absent from browser bundles, logs, reports, and API responses.
4. Citation and target-identifier audits pass the benchmark gates.
5. Report deletion removes uploaded files, extracted text, embeddings, and derived evidence.
6. Independent expert review is complete and archived anonymously with qualification and date.
7. Manuscript language matches the validated implementation status.
