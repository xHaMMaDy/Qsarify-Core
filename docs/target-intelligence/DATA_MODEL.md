# Data Model: Target Intelligence Assistant

The following is a proposed Supabase/PostgreSQL design. Table names are stable planning identifiers; migration names may change during implementation.

## 1. Core entities

| Table | Purpose | Ownership |
|---|---|---|
| `ti_runs` | One research request and its lifecycle | User or anonymous run token |
| `ti_messages` | User/assistant interaction metadata | Run owner |
| `ti_sources` | Literature/database/upload source records | Run owner |
| `ti_source_evidence` | Bounded excerpts and structured claims | Run owner |
| `ti_targets` | Normalized target entities | Run/report owner |
| `ti_target_scores` | Independent and composite scores | Run/report owner |
| `ti_reports` | Versioned completed report metadata | User |
| `ti_uploads` | Saved private user files | User |
| `ti_usage_events` | Quota and cost accounting | User/system |
| `ti_admin_settings` | Provider/access/quota settings | Admin only |
| `ti_audit_events` | Security and configuration audit trail | Admin/system |
| `ti_benchmark_versions` | Benchmark version metadata | Admin/reviewer |
| `ti_benchmark_cases` | Disease/target benchmark cases | Admin/reviewer |
| `ti_benchmark_reviews` | Anonymous expert scoring/review | Admin/reviewer |
| `ti_workspaces` | User-owned Target Modeling Workspace lifecycle | User |
| `ti_workspace_targets` | Target snapshots selected from saved reports | User |
| `ti_training_datasets` | Versioned real ChEMBL dataset snapshots and curation output for workspace targets | User |
| `ti_model_artifacts` | Candidate model artifacts, metrics, AD summaries, and model-card metadata | User |
| `ti_model_deployments` | Approval-gated, versioned registrations of server-owned artifacts available in Model Playground | User |
| `ti_training_runs` | Durable, retryable, cancellable training orchestration and progress state | User |

## 2. Important columns

### `ti_runs`

- `id uuid primary key`
- `user_id uuid nullable references auth.users`
- `anonymous_run_hash text nullable`
- `question text`
- `input_type text`
- `access_mode text`
- `status text`
- `requested_sources jsonb`
- `ranking_weights jsonb`
- `provider_route jsonb` — provider/model identifiers only, never secrets
- `retrieval_started_at`, `completed_at`, `expires_at`
- `created_at`, `updated_at`

### `ti_sources`

- `id uuid primary key`
- `run_id uuid references ti_runs on delete cascade`
- `source_type` — `pubmed`, `europe_pmc`, `chembl`, `uniprot`, `openalex`, `crossref`, `upload`, `user_text`
- `stable_id`, `doi`, `url`, `title`, `publication_year`
- `evidence_tier`
- `retrieved_at`
- `source_snapshot_hash`
- `license_or_access_note`

### `ti_source_evidence`

- `id uuid primary key`
- `source_id uuid references ti_sources on delete cascade`
- `target_id uuid nullable references ti_targets on delete cascade`
- `excerpt text`
- `claim_type`
- `polarity` — `supporting`, `contradictory`, `neutral`, `uncertain`
- `species`, `model_system`, `assay_context`
- `start_offset`, `end_offset` nullable
- `extraction_method` — `structured`, `rule`, `llm_assisted`
- `confidence numeric`

### `ti_targets`

- `id uuid primary key`
- `run_id uuid references ti_runs on delete cascade`
- `canonical_name`
- `uniprot_accession`
- `uniprot_reviewed boolean`
- `chembl_target_id`
- `gene_symbols jsonb`
- `pathway_context jsonb`
- `organism`
- `normalization_status`
- `normalization_evidence jsonb`

### `ti_target_scores`

- `target_id uuid references ti_targets on delete cascade`
- `biological_relevance numeric`
- `evidence_quality numeric`
- `qsar_readiness numeric`
- `composite_score numeric`
- `score_version`
- `score_explanations jsonb`
- `missing_data jsonb`
- `calculated_at`

## 3. Retention and deletion

- Temporary runs and uploads expire according to administrator retention settings.
- Saving a report promotes its source metadata/evidence into the report ownership boundary.
- Deleting a report cascades to uploaded files, extracted text, embeddings, evidence, scores, and report-specific messages.
- Aggregated quota counters may be retained in non-identifying form for operational reporting.
- Provider keys are not stored in any user/report table.
- Deleting a workspace cascades to its selected target snapshots; deleting a source report cascades to snapshots derived from that report.
- Deleting a workspace cascades to collected dataset snapshots; dataset rows are never fabricated by the application.
- Deleting a workspace cascades to model deployments and model artifacts. Local artifact files are not silently deleted; cleanup remains an explicit retention operation.
- Deployment rows retain a SHA-256 digest and size for the validated artifact, never a browser-facing artifact path.
- Deployment deactivation and rollback preserve both registrations and source
  artifacts; rollback uses the database transaction function
  `rollback_ti_model_deployment`.
- Training runs retain dataset IDs, task/architecture/model configuration,
  attempt/cancellation state, progress, warnings, expected cost/runtime, and
  resulting artifact IDs. Raw records remain in the versioned dataset rows.
- Regression and classification review artifacts use the same versioned model
  artifact boundary but preserve task-specific metrics: regression stores RMSE,
  MAE, and R² while classification stores MCC, balanced accuracy, ROC-AUC,
  PR-AUC, and F1.
- No schema change was required for the final local security/cost audit;
  expected runtime, expected cost, usage metadata, and ownership fields already
  provide the required audit boundary.
- Target insert/update/delete operations touch the parent workspace timestamp so
  the default workspace selector cannot fall behind the active study list.
- Dataset snapshots preserve raw collected rows separately from `curated_records`; invalid/corrupt structures are excluded with a curation summary rather than silently rewritten. `preparation_summary` records deterministic feature width, label/target counts, scaffold count, fingerprint/descriptors, and split strategy.
- Training-run records are independently observable from dataset snapshots;
  queued, failed, cancelled, and retryable runs remain valid lifecycle records
  even when `dataset_ids` is empty or no dataset is currently attached. This is
  an operational visibility rule and requires no schema relaxation beyond the
  existing `dataset_ids` default.

## 4. RLS requirements

- Users can select, insert, update, and delete only their own reports, runs, sources, uploads, and evidence.
- Anonymous runs cannot be queried after their signed run token expires.
- Admin-only tables require the existing admin predicate and server-side checks.
- Service-role operations are confined to server-side administrative jobs and are never exposed to the browser.
- Cross-user target/report identifiers must not be enumerable.

## 5. Storage

Use a private storage bucket with paths scoped by user ID and report ID, for example:

`target-intelligence/{user_id}/{report_id}/{upload_id}.pdf`

Storage rules must prevent path traversal, public listing, and cross-tenant reads.
