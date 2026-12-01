# Target Modeling Workspace V2 — P6 release checklist

This is the release gate for the `/TargetModelingWorkspace` redesign. V2 was
enabled on 2026-09-14 under an owner-approved staging-test waiver; unchecked
items below remain recorded operational risks.

## Verified locally

- [x] Backend unit/contract suite passes (`165 passed` after the final source changes).
- [x] Frontend lint and TypeScript checks pass.
- [x] Production frontend build passes; existing unrelated dynamic-route
      messages are recorded in the audit.
- [x] Disposable PostgreSQL migration/RLS verifier passes through the P6
      audit, public-quota, uploaded-model, account-retention, and quota-default
      migrations.
- [x] Every V2 forward migration has a data-preserving operational rollback;
      parity is enforced by the migration contract suite and release preflight.
- [x] Account deletion now has a fixed 180-day, owner-scoped purge schedule;
      the cleanup worker handles it after the Study 30-day archive pass.
- [x] Fresh installations default public search to 10/day without overwriting
      existing administrator-configured quotas.
- [x] Ordered V2 migrations applied to the configured Supabase project on
      2026-09-14; post-check confirms all required
      tables/RLS are present, Realtime publishes `ti_job_events`, and the live
      admin quota value (`50/day`) was preserved.
- [x] `target_modeling_workspace_v2` enabled by the owner after the staging
      E2E gate was explicitly waived; the rollback remains setting it to
      `FALSE`.
- [x] Durable report-chat quotas applied to the configured Supabase project;
      anonymous and authenticated chat limits are separate from search limits
      and consume the atomic `chat_request` quota path.
- [x] Realtime job-event path has a five-second polling fallback.
- [x] Redesign workflow contains no native `alert`, `confirm`, or `prompt`.
- [x] Study Hub renders at desktop and mobile widths in the live local browser.
- [x] Landing Target Intelligence showcase handoff is browser-tested and
      confirmed not to trigger a search before explicit user action.
- [x] User-uploaded PKL/joblib models use an owner-scoped registry, isolated
      capability inspection, explicit profile confirmation, and bounded feature
      prediction.
- [x] Partial Target Intelligence source failures expose a user-facing retry
      action and non-JSON responses are converted to safe errors.
- [x] UUID-backed public deployment page has an owner-only control boundary.
- [x] Artifact validation/prediction uses the short-lived model worker facade.
- [x] Internal worker-server token boundary is covered by a loopback integration
      test.
- [x] Public prediction has an atomic distributed quota path with a bounded
      local fallback.
- [x] Deployment validation freezes the isolated worker capability profile into
      model-card metadata.
- [x] Sanitized source candidate packaged at
      `release/qsarify-target-modeling-workspace-v2-2026-09-14-final-release-10.zip`
      with an external SHA-256 sidecar; the handoff checksum is generated from
      the final archive after documentation changes;
      this is a manual deployment candidate, not proof of production rollout.
- [x] Non-mutating VPS release preflight and deployment/rollback runbook added.

## Required before production migration

- [x] Apply migrations in order P0, P1, P2, P3, P4, P5, uploaded-model
      registry, account-retention queue, and quota-default alignment during a
      maintenance window using the approved Supabase runner.
- [x] Verify `get_ti_capabilities()` reports the V2 flag disabled before rollout.
- [ ] Run authenticated owner/editor/reviewer/viewer/outsider E2E tests against
      a staging database with production-like RLS (owner-approved waiver used
      for the current rollout).
- [ ] Configure `QSARIFY_PUBLIC_INTERNAL_TOKEN` independently in Next and
      Flask; verify it is absent from logs and client bundles.
- [ ] Run the model worker in the dedicated no-network container with CPU,
      memory, file-size, timeout, and process-termination limits (Docker
      deferred by owner; current VPS uses the loopback-bound supervised source
      worker).
- [ ] Configure provider budget alerts and verify alert delivery; public,
      search, chat, and training quota enforcement is now durable, but the
      local in-memory limiter remains only a fallback when Supabase is absent.
- [ ] Verify backup/restore and archive cleanup jobs, including 30-day Study
      recovery expiry and the 180-day account-deletion retention policy.
- [ ] Run visual regression at desktop, tablet, mobile, reduced-motion, and
      Arabic assistant-chat RTL states.
- [ ] Produce the sanitized package and external SHA-256 checksum only after
      the above gates are green.

## Rollback

1. Disable `target_modeling_workspace_v2` through the admin-safe database
   setting or the operational rollback migration.
2. Disable public predictions/downloads with the P5 registry rollback.
3. Stop new V2 worker claims and allow active jobs to reach a terminal state or
   cancel them through the in-app lifecycle.
4. Preserve Studies, datasets, model artifacts, manifests, and audit records.
5. Revert the package only after capturing logs, migration status, and a
   database backup identifier.
