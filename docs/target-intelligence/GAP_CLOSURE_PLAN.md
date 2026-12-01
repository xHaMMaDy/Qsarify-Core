# Target Intelligence Gap-Closure Plan

Date: 2026-09-11  
Status: Active execution plan

## Goal

Move Target Intelligence from a working prototype to a reproducible, evidence-grounded platform feature suitable for independent scientific review and later manuscript inclusion.

## Execution order

### G1 — Evidence and ChEMBL reliability

- Add ChEMBL lookup caching and fallback queries.
- Distinguish `not_found`, `temporarily_unavailable`, and `not_yet_checked`.
- Preserve API error provenance instead of converting failures into missing biology.
- Add regression fixtures for APP, MAPT, BACE1, AChE, and an unmapped human protein.

Exit gate: target cards do not report `QSAR-unready` solely because a transient ChEMBL request failed.

### G2 — User-literature evidence ingestion

- Download private uploads through Supabase Storage using the server worker.
- Extract bounded PDF/plain-text/Markdown content.
- Add upload sources to the evidence context and report provenance.
- Reject unsupported/malicious content safely.

Exit gate: a saved PDF contributes source-linked evidence or an explicit extraction warning.

### G3 — Durable execution

- Keep the worker entry point, add run polling and retry states.
- Process queued runs outside the request lifecycle.
- Record progress, failure reason, model/provider, and token usage.
- Document the production queue requirement and local worker command.

Exit gate: a worker restart does not lose a run or produce an untraceable result.

### G4 — Multi-model verification

- Activate the independent verifier only for disagreement/low confidence.
- Validate all verifier citations and identifiers against original evidence.
- Store model names, escalation reason, and usage metadata.

Exit gate: verifier output cannot introduce an unrecognized source or identifier.

### G5 — Reports and workflow integration

- Complete PDF export.
- Add `Use this target in Data Collection` with target/filters/provenance prefill.
- Keep report immutable; create a new run for changed assumptions.

Exit gate: JSON/Markdown/PDF exports preserve report version and provenance, and Data Collection opens with the selected target.

### G6 — Usage, quota, and operations

- Persist provider usage events and estimated cost.
- Add admin usage/cost view and provider/model configuration visibility.
- Replace process-local public limits with a durable quota source before deployment.

Exit gate: quota failures are JSON, explain recovery, and cannot expose provider secrets.

### G7 — Benchmark and independent review

- Populate the 20-disease benchmark with source-backed cases.
- Run ranking, identifier, citation, contradiction, hallucination, latency, and cost metrics.
- Obtain anonymous independent expert review.

External dependency: curated gold cases and qualified reviewer response.

### G8 — Manuscript and release evidence

- Update manuscript only after G1–G7 gates pass.
- Add workflow figure, metrics table, limitations, provider disclosure, and reproducibility bundle.
- Keep OECD claims limited to separately evidenced QSAR/QMRF material.

External dependency: final benchmark/reviewer results and release archive/DOI.

## Current status

| Gap | Status |
|---|---|
| Retrieval and deterministic ranking | Implemented |
| LLM extraction harness | Implemented; verifier escalation is gated and active when configured; Supabase model allowlist/token ceiling now enforced server-side |
| Report-scoped chat | Implemented; anonymous history is browser-local, authenticated saved-report history is RLS-protected and deletable |
| Ambiguity/out-of-scope routing | Implemented |
| Private upload registration/storage | Implemented |
| DOI/PMID/URL/pasted-text inputs | Implemented for bounded direct and authenticated durable searches; DOI/PMID metadata is retrieved, URLs are provenance-only and never fetched automatically |
| Upload evidence in retrieval context | Worker/context integration implemented; extraction failures now surface as provenance/limitation warnings; end-to-end hosted upload test pending |
| Durable worker entry point | Run cancellation/retry/expiry and atomic queued-run claiming implemented; production queue integration pending |
| Durable reference inputs | DOI/PMID/pasted-text inputs now persist in authenticated `ti_runs` and are consumed by the worker; production queue integration remains pending |
| ChEMBL reliability | Caching/fallback/status distinction implemented; regression tests pass; source-backed benchmark pending |
| PDF export | Implemented for saved reports with target evidence IDs, source provenance, ranking configuration, and limitations |
| Data Collection handoff | Authenticated confirmation flow now creates an RLS-protected handoff record and prefilled Data Collection request; automatic retrieval/training remains disabled |
| Usage/cost dashboard | Implemented locally: admin-only token/event summary endpoint and settings view; provider cost remains unavailable when not returned by the provider |
| Distributed production quotas | Atomic Supabase quota consumption with process-local fallback implemented; production queue/distributed deployment still pending |
| Error traceability | Target Intelligence API errors now return a request ID in JSON and `X-Request-ID`; broader legacy API coverage remains unchanged |
| 20-disease benchmark | Deterministic metric evaluator and strict CLI implemented; source-backed 20-disease gold-case curation remains pending |
| Independent verifier benchmark | Verifier configuration/validation implemented; conflict fixtures pending |
| Direct OpenAI/Azure/Anthropic runtime adapters | Real fail-closed adapters implemented; unconfigured alternatives are skipped and OpenRouter remains the only configured live gateway |
| Independent expert review | Pending external input |
| Manuscript update | Blocked until validation evidence exists |

## Stop conditions

- Do not label a target as QSAR-unready solely because of a source timeout.
- Do not claim independent validation from an LLM answer.
- Do not publish provider keys, user uploads, or private reports.
- Do not update the manuscript with unvalidated feature claims.
