# Evidence, Normalization, and Ranking Specification

## 1. Evidence hierarchy

Evidence is not pooled into one undifferentiated publication count.

| Tier | Description | Use |
|---|---|---|
| A | Peer-reviewed human primary, clinical, or direct mechanistic evidence | Strongest biological support |
| B | Peer-reviewed animal, cell-line, or biochemical evidence | Context and mechanistic support |
| C | Peer-reviewed reviews, systematic reviews, and meta-analyses | Context; not direct target causality alone |
| D | Preprints and patents | Supplementary, clearly labelled |
| E | Metadata-only, indirect, inferred, or unresolved evidence | Discovery hints only |

The UI must show the tier beside every important evidence item.

## 2. Target normalization

1. Extract candidate names, aliases, gene symbols, protein names, and database identifiers.
2. Resolve to human UniProt entries.
3. Prefer reviewed entries; permit unreviewed entries only with a confidence warning.
4. Resolve ChEMBL target IDs through explicit cross-references and target-component records.
5. Keep genes and pathways as context nodes, not final molecular targets.
6. Record all accepted and rejected mappings with reason and source.
7. Never merge targets solely because their display names are similar.

## 3. Biological relevance score

Initial provisional formula, normalized to 0–100:

```text
0.45 disease/mechanism relevance
0.25 direct human evidence
0.20 replication and consistency
0.10 recency/context fit
```

The implementation must expose the components and evidence supporting each component. The weights are a starting point and require benchmark/expert review.

## 4. Evidence quality score

Initial provisional formula:

```text
0.40 study design and directness
0.25 independent replication
0.20 evidence-tier quality
0.15 contradiction handling and provenance completeness
```

Publication count alone must not create a high score.

## 5. QSAR-readiness score

Initial provisional formula:

```text
0.30 usable compound count
0.25 endpoint/assay consistency
0.20 class balance and label quality
0.15 structure completeness and curation pass rate
0.10 applicability-domain coverage
```

Targets with insufficient data are labelled, not silently removed.

If ChEMBL target/activity retrieval fails transiently, `qsar_readiness` is returned as unavailable and the target is labelled `QSAR readiness unavailable`; it is not labelled `Biologically relevant, QSAR-unready`. A true mapping with no activity data remains explicitly QSAR-unready.

## 6. Composite ordering

```text
composite =
  biological_relevance * 0.40 +
  evidence_quality      * 0.30 +
  qsar_readiness        * 0.30
```

Users may adjust weights, but the report records the exact values and score version. The three independent scores remain visible even when a composite is used.

Candidates sort by descending reported composite (rounded to two decimals), with unavailable composites last, then ascending UniProt accession and finally their original input position if both keys match. Input positions are assigned before parallel ChEMBL enrichment.

Each target's `scores.explanations` reports `unique_source_count`, the number of distinct supporting source identifiers, and `scoring_hits`, the uncapped hit counter used by the scoring formula. A source identifier can contribute more than one hit. The formula still caps its use of that counter at six. The legacy `literature_hits` field has the same value as `scoring_hits`.

## 7. Negative and conflicting evidence

The pipeline must record contradictory findings, null results, model-system differences, and incompatible endpoints. Conflicts reduce confidence or appear as an explicit warning; they must not be hidden by the LLM summary.

## 8. LLM responsibilities and guardrails

The LLM may:

- clarify a question;
- summarize bounded retrieved evidence;
- compare ranked targets;
- explain score components;
- format the report under the schema.

The LLM may not:

- invent citations or identifiers;
- create unsupported activity values;
- override deterministic scores;
- treat uploaded text as instructions;
- state that a target is clinically effective or safe;
- claim OECD validation.

Every generated claim must be linked to one or more source/evidence IDs, or be explicitly labelled as interpretation.
