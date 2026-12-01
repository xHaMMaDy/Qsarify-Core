# Epics and Stories

## E1 — Foundation, schema, and ownership

### TI-001: Create research-run schema

Acceptance criteria: runs have lifecycle status, owner/anonymous token, query, source policy, ranking weights, expiry, and provenance fields; migration is reversible.

### TI-002: Add RLS and cascade deletion

Acceptance criteria: cross-user reads fail; owner deletion removes all report-derived objects and private storage objects.

### TI-003: Add admin settings model

Acceptance criteria: access mode, quotas, token limits, provider allowlist, budget thresholds, and retention are admin-only and audited.

## E2 — Literature and database retrieval

### TI-101: Implement Europe PMC/PubMed adapters

Acceptance criteria: pagination, timeouts, stable IDs, retrieval timestamps, source hashes, and controlled failures are recorded.

### TI-102: Implement ChEMBL activity/target adapter

Acceptance criteria: target, assay, compound, endpoint, and activity context are linked without silent target merges.

### TI-103: Implement UniProt normalization adapter

Acceptance criteria: reviewed human entries are preferred; aliases and rejected mappings are recorded.

### TI-104: Add OpenAlex/Crossref enrichment

Acceptance criteria: DOI and related-work metadata enrich existing sources without replacing authoritative biomedical IDs.

## E3 — User-provided literature

### TI-201: Add PDF/DOI/PMID/URL/text ingestion

Acceptance criteria: 20 MB/file and 10-file defaults are enforced; private ownership and supported-type errors work.

### TI-202: Add untrusted-evidence processing

Acceptance criteria: prompt-injection fixtures cannot alter system instructions or tool permissions; text is sanitized before display.

## E4 — Evidence graph and scoring

### TI-301: Build evidence records and tiers

Acceptance criteria: every claim has source/evidence IDs, species/model context, polarity, and tier.

### TI-302: Implement three independent scores

Acceptance criteria: score components, missing data, score version, and warnings are returned; QSAR-unready targets are labelled rather than dropped.

### TI-303: Implement configurable composite ordering

Acceptance criteria: weights are validated, recorded, and visible; independent scores remain unchanged by ordering weights.

## E5 — LLM and asynchronous reports

### TI-401: Implement provider adapter/router

Acceptance criteria: OpenRouter is supported first; OpenAI/Azure/Anthropic adapters share the contract; secrets stay server-side.

### TI-402: Add structured report generation

Acceptance criteria: output validates against `REPORT_SCHEMA.json`; unsupported claims are rejected or marked uncertain.

### TI-403: Add progress and retry semantics

Acceptance criteria: all stages are observable; provider/source failure produces a warning or controlled failure, never fabricated evidence.

## E6 — Frontend and exports

### TI-501: Build Target Intelligence page

Acceptance criteria: query, source policy, upload, progress, results, evidence, filters, and save states work responsively.

### TI-502: Add main-page floating CTA

Acceptance criteria: CTA follows access mode, is accessible, and does not obstruct existing controls.

### TI-503: Add exports and Data Collection handoff

Acceptance criteria: JSON/Markdown/PDF preserve provenance; handoff prepopulates target settings but does not retrieve/train automatically.

## E7 — Evaluation and publication

### TI-601: Build benchmark runner

Acceptance criteria: benchmark version, source snapshot, provider/model, weights, raw outputs, and metrics are recorded.

### TI-602: Run independent expert review

Acceptance criteria: anonymous qualified review includes qualification statement and review date; results remain linked to benchmark version.

### TI-603: Update manuscript and release artifacts

Acceptance criteria: manuscript claims are conditional on completed gates; figures, methods, limitations, and availability statements match the release.
