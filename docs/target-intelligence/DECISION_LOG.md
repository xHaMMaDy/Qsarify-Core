# Decision Log

## Confirmed decisions

| ID | Decision | Status |
|---|---|---|
| D-001 | Support any disease and all question types | Confirmed |
| D-002 | Human protein targets first; genes/pathways are context | Confirmed |
| D-003 | Keep evidence tiers separate | Confirmed |
| D-004 | Peer-reviewed literature is primary; preprints/patents supplementary | Confirmed |
| D-005 | Top 10 by default with filters and pagination | Confirmed |
| D-006 | Display three independent scores and configurable composite ordering | Confirmed |
| D-007 | Default weights are 40/30/30 for biological/evidence/QSAR | Confirmed |
| D-008 | Biological relevance does not require QSAR readiness | Confirmed |
| D-009 | OpenRouter primary; OpenAI/Azure/Anthropic alternatives | Confirmed |
| D-010 | Provider keys and configuration are administrator-only | Confirmed |
| D-011 | Public/authenticated access is administrator-selectable | Confirmed |
| D-012 | Anonymous 10/day in the current local/beta configuration; authenticated 20/day. The initial product default was 3/day and production quotas remain an admin/deployment decision. | Confirmed |
| D-013 | Reports are versioned and provenance-rich | Confirmed |
| D-014 | User deletion cascades through all derived report data | Confirmed |
| D-015 | Current literature is retrieved on demand; old reports are not silently replaced | Confirmed |
| D-016 | PDF, DOI, PMID, URL, and pasted text are supported | Confirmed |
| D-017 | User literature is private and untrusted evidence | Confirmed |
| D-018 | JSON, Markdown, PDF, and Data Collection handoff are supported | Confirmed |
| D-019 | A floating main-page entry point and dedicated page are required | Confirmed |
| D-020 | Benchmark uses approximately 20 diverse diseases and independent expert review | Confirmed |
| D-021 | The manuscript is updated only after implementation and validation | Confirmed |

## Provisional implementation defaults

- OpenRouter model selection is admin-configurable; no model is hard-coded in the UI.
- Source set: Europe PMC, PubMed, ChEMBL, UniProt, OpenAlex, Crossref.
- 20 MB/file and 10 files/analysis.
- Budget alerts at 80% and 100%.
- Report export includes JSON, Markdown, and PDF.
- Initial job runner may reuse existing background-task patterns, but production durability must be verified.

## External inputs still required before release

- Deployment provider credentials and selected model allowlist.
- Hosted Supabase schema/RLS verification.
- Expert-reviewed benchmark cases.
- Independent expert review response.
- Final public repository/DOI and manuscript submission metadata.
