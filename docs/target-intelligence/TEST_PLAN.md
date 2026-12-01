# Test Plan: Target Intelligence Assistant

## 1. Unit tests

- Query parsing and clarification decisions.
- Source adapters and pagination.
- DOI/PMID/URL normalization.
- UniProt and ChEMBL target mapping.
- Evidence-tier classification.
- Score calculations and weight validation.
- QSAR-readiness feature calculations.
- Report schema validation.
- Provider routing, fallback, timeout, and token-limit handling.
- Quota counters and reset windows.
- Filename/content-type/size validation.

## 2. Scientific contract tests

- Known disease/target fixtures resolve to the expected reviewed UniProt entry.
- ChEMBL target joins do not silently merge unrelated targets.
- Supporting and contradictory evidence remain separate.
- A target with insufficient compounds receives the QSAR-unready label.
- No report is complete without source IDs and retrieval timestamps.
- The LLM cannot alter deterministic identifiers or scores.

## 3. API and authorization tests

- Public mode permits only quota-limited analysis.
- Authenticated mode permits save/upload/export according to ownership.
- Authenticated user A cannot read user B’s runs, reports, uploads, evidence, or exports.
- Non-admin users cannot read or update provider settings.

## Target Modeling Workspace foundation acceptance evidence

- Database migration `20260912_target_modeling_workspace.sql` is idempotent and was applied to the configured beta Supabase database.
- `ti_workspaces` and `ti_workspace_targets` exist with RLS enabled; workspace and target ownership policies are defined in the migration.
- Unauthenticated browser smoke of `/TargetModelingWorkspace` shows the controlled authentication-required state.
- Production frontend build includes `/TargetModelingWorkspace` and both workspace API routes.
- Authenticated live fixture now covers target retrieval, report save, target snapshot insertion, and AI study-plan generation. A separate fixture-labelled downstream E2E covers curation, preparation, durable training, approval, deployment, and single/bulk prediction.
- Authenticated training-lifecycle fixture covers the workspace Cancel and
  Retry controls, terminal cancellation, retry queueing, and attempt-count
  increment using an explicitly fixture-labelled queued run.
- The authenticated downstream fixture asserts the classification review
  surface exposes MCC, balanced accuracy, ROC-AUC, PR-AUC, F1, applicability
  domain similarity, train/test counts, and scaffold counts before approval.
- The authenticated regression fixture asserts RMSE, MAE, R², applicability
  domain similarity, train/test counts, and scaffold counts before approval.
- The authenticated deployment-contract fixture rejects invalid workspace IDs,
  missing confirmation, and unapproved artifacts before any provider/deploy
  call.
- Final security/cost audit scans source, browser bundles, configured quotas,
  usage metadata, and training expected-cost fields without printing secrets.
- Worker operations tests verify heartbeat health/degraded states and the
  bounded one-shot CLI contract.
- Container smoke checks verify the frontend HTTP response, backend `/health`,
  and training-worker CLI entrypoint using placeholder/non-production values.
- Production Docker images and the lightweight dev Compose profile are checked
  for Compose configuration validity and local build/smoke behavior; VPS
  deployment remains an explicit operational action.
- Authenticated cross-user isolation E2E verifies that a user cannot read,
  cancel, or create training runs in another user's workspace.
- The real APP ChEMBL collection path is recorded as a performance gate because 1,878 activities plus molecule detail retrieval exceed the current browser timeout.
- Admin updates are audited.
- Invalid weights, oversized files, private URLs, and unsupported content types fail safely.
- DOI/PMID normalization, HTTPS-only URL handling, private/local URL rejection, and bounded pasted-text provenance are tested.
- Error payloads contain request IDs but no secrets.

## 4. Deletion tests

Delete a saved report and verify removal of:

- report row;
- run/messages;
- uploaded object;
- extracted text;
- embeddings;
- source/evidence rows;
- target scores;
- export cache;
- user-visible report index entry.

## 5. Security tests

- Prompt-injection fixtures in PDFs, abstracts, and pasted text.
- SSRF fixtures for loopback, private, link-local, redirect, and oversized URLs.
- PDF parser/resource exhaustion fixtures.
- XSS/HTML/Markdown rendering fixtures.
- Provider-key redaction tests across logs and errors.
- Quota bypass attempts across sessions and headers.
- Admin authorization and RLS regression tests.
- Report-chat ownership, restoration, independent history deletion, and cascade deletion tests.

## 6. Frontend E2E tests

- Floating CTA opens Target Intelligence.
- Public mode can run a limited query but cannot save/upload/export.
- Authenticated user can upload, run, save, delete, export, and create a Data Collection handoff.
- Progress state transitions render correctly.
- Target card evidence drawer and filters work with keyboard navigation.
- Provider failure and no-evidence states are understandable.

## 7. Reproducibility tests

- Frozen fixtures produce stable normalized targets and score components.
- Report JSON validates against `REPORT_SCHEMA.json`.
- Markdown/PDF exports preserve report version and citations.
- Benchmark reruns record exact configuration and source snapshot identifiers.

## 8. Target Modeling Workspace commands and latest evidence

```powershell
cd backend
.venv\Scripts\python.exe -m pytest tests -q
cd ..\frontend
pnpm lint
pnpm exec tsc --noEmit
pnpm build
pnpm e2e -- workspace-deployment.spec.ts
pnpm e2e -- authenticated-workspace.spec.ts
pnpm e2e -- authenticated-training-fixture.spec.ts
pnpm e2e -- authenticated-training-lifecycle.spec.ts
pnpm e2e -- authenticated-regression-fixture.spec.ts
pnpm e2e -- authenticated-deployment-contract.spec.ts
pnpm e2e -- authenticated-cross-user-isolation.spec.ts
```

Latest verified beta results: backend `119 passed`; unauthenticated/responsive
E2E `4 passed`; authenticated workspace E2E `1 passed`; authenticated live
target/collection E2E `1 passed`; authenticated fixture-labelled downstream
E2E `1 passed`; pooled fixture E2E `1 passed`; training-lifecycle fixture
E2E `1 passed` (Cancel/Retry plus desktop/tablet/mobile screenshots);
authenticated downstream fixture `1 passed` with classification-metrics review
assertions and screenshot evidence; authenticated regression fixture `1 passed`
with regression-metrics review assertions and screenshot evidence.
The deployment-contract fixture also passed with all three negative-path
assertions; the cross-user isolation fixture passed with owner-boundary
assertions. Compose validation passed for VPS, bootstrap, and dev profiles.
