# Traceability Matrix

| Requirement | Design artifact | Proposed implementation area | Verification |
|---|---|---|---|
| Any natural-language research question | `PRODUCT_REQUIREMENTS.md` | Target Intelligence query API/UI | Query parsing tests |
| Human protein normalization | `EVIDENCE_AND_RANKING.md` | Flask target normalizer, UniProt adapter | Identifier fixtures |
| Evidence tiers | `EVIDENCE_AND_RANKING.md` | Evidence builder/UI badges | Tier classification tests |
| ChEMBL/UniProt integration | `TECHNICAL_ARCHITECTURE.md` | Existing scientific backend adapters | Source contract tests |
| Three independent scores | `EVIDENCE_AND_RANKING.md` | Ranking service | Score fixtures |
| QSAR-unready label | `PRODUCT_REQUIREMENTS.md` | Readiness assessor/cards | Scientific tests |
| Admin provider settings | `TECHNICAL_ARCHITECTURE.md` | Existing admin settings/API | Admin/RLS tests |
| Anonymous/authenticated modes | `API_CONTRACT.md` | Next API + Supabase auth | Auth/quota E2E |
| Private uploads | `DATA_MODEL.md` | Supabase Storage + parser | Ownership/deletion tests |
| Prompt-injection defense | `SECURITY_PRIVACY.md` | LLM adapter/evidence boundary | Security fixtures |
| Progress reporting | `API_CONTRACT.md` | Job state + polling/SSE | Async API tests |
| Versioned reports | `REPORT_SCHEMA.json` | Report persistence/export | Schema/reproducibility tests |
| Data Collection handoff | `UX_SPECIFICATION.md` | Handoff API + DataCollection page | Integration E2E |
| Benchmark and expert review | `EVALUATION_BENCHMARK.md` | Benchmark runner/artifacts | Metric/review audit |
| Manuscript claim boundary | `MANUSCRIPT_IMPACT.md` | Release documentation | Publication readiness review |
