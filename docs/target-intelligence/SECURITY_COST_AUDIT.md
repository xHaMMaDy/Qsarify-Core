# Target Intelligence / Target Modeling Security and Cost Audit

Date: 2026-09-12
Status: local/beta audit complete for the verified paths; production release gates remain open.

Detailed scan evidence: `FINAL_SECURITY_COST_EVIDENCE.md`.

## Confirmed security controls

- Browser routes require Supabase authentication for workspaces, datasets,
  artifacts, training runs, deployments, and prediction.
- Supabase RLS is enabled and policy-verified for `ti_model_artifacts`,
  `ti_model_deployments`, and `ti_training_runs`.
- Provider and service-role keys are server-side only; no `NEXT_PUBLIC_*` key
  carries a secret.
- The legacy synchronous training route is tombstoned with `410`; it no longer
  returns joblib paths. Durable runs expose progress and artifact IDs only.
- Flask validates artifact paths against the configured workspace artifact root,
  validates the SHA-256 digest at deployment, and rechecks owner/status/dataset
  access at prediction time.
- Pooled prediction requires a frozen target identity and rejects unknown
  identities.
- Uploads, report text, provider prompts, and local artifact paths are not
  included in the workspace Model Playground response contract.

## Confirmed quota/cost controls

- The historical beta audit recorded `public_daily_analyses=50`; the current
  release default is `10` unless an administrator changes it,
  `authenticated_daily_analyses=20`, `access_mode=public`, and `enabled=true`.
- Flask environment limits currently report `50 per day` for public Target
  Intelligence searches and `20 per day` for report chat.
- Provider usage events store model/token/cost metadata without prompts, IPs,
  or provider keys.
- Durable training runs persist expected runtime and expected cost metadata;
  local beta training has expected provider cost `0` and is bounded by dataset,
  model-family, batch, and expiry limits.
- Workspace training creation enforces a deployment-configured daily quota
  (default `3`) and concurrent-run limit (default `1`), returning explicit
  `training_quota_exceeded` or `training_concurrency_limit` codes.
- Deployment validation is local/beta and records zero provider cost.
- ChEMBL collection uses bounded 50-ID molecule batches with per-batch fallback
  to single-record retrieval; it preserves real source rows while reducing
  avoidable request fan-out.
- Final local smoke checks returned `401` for unauthenticated deployment and
  training-run registries, `410` for the Next legacy training route, and `401`
  for the protected Flask legacy route.
- The authenticated training-lifecycle fixture verified owner-scoped queued
  cancellation and retry attempt increments; no provider call or cost is used
  by this lifecycle path. The fixture user and workspace are deleted after the
  run.
- The downstream metrics-review fixture used the same temporary-user cleanup
  boundary and did not expose provider keys, raw artifact paths, or private
  records in the screenshot; metric values were fixture-labelled, not
  production scientific results.
- The regression metrics-review fixture used the same explicit dependent-row
  cleanup order and fixture-only warning boundary; no provider call was made.
- The deployment-contract fixture confirmed that invalid identifiers and missing
  approval/confirmation fail before deployment validation, registration, or
  provider use.
- Worker heartbeat output contains operational counts and timing only; it does
  not include prompts, provider keys, private rows, artifact paths, or user
  identifiers. One-shot failures return a non-zero process status for external
  alerting.
- The final local source and browser-bundle scan found no service-role value,
  provider-key literal, or `NEXT_PUBLIC_*` secret declaration. The public
  anonymous Supabase key is present only as expected public-client configuration.
- Migration audit found 10 Target Modeling migrations and 0 missing rollback
  notes.
- The VPS Compose configuration was validated with placeholder values; its
  frontend section excludes service-role and provider-key environment entries.
- Production images were built and smoke-tested locally; the personal-PC dev
  profile keeps server-only credentials out of the frontend and persists package
  caches in named volumes.
- Local container smoke tests confirmed the frontend and backend health paths
  without using real VPS credentials; the backend `/health` endpoint is public
  only for liveness checks and exposes no data.
- The final source-package audit passed with zero excluded entries and a
  matching external SHA-256 checksum; production/VPS deployment was not run.
- The incoming server snapshot was inspected and its `.env`/generated artifacts
  were excluded from local synchronization; local secret values remained
  unchanged and absent from the browser bundle.

## Open release audit items

- Add distributed production queue limits and process-level training resource
  limits before public deployment.
- Restore/verify provider capacity or budget availability before rerunning the
  live real-data training/deployment attempt; the last attempt returned a
  controlled provider `502` and did not create a deployment.
- Provider budget errors are now classified as `provider_budget_exceeded` with
  HTTP `429`, preserving the external cause without exposing credentials.
- Configure provider budget alerts from real billing data.
- Run the remaining production-isolation audit against the deployed queue and
  alerting topology; local authenticated cross-user, secret-leak, cancellation,
  rollback, and full single/bulk prediction E2E paths are now covered.
- Obtain the independent scientific review and freeze the benchmark cases.
