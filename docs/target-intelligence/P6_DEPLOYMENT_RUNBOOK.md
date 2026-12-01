# Target Modeling Workspace V2 deployment runbook

This runbook is for the package-based VPS deployment selected for QSARify. It
does not authorize production changes by itself.

## Preflight

1. Copy the sanitized package to the VPS and extract it outside the public web
   root.
2. Create `deploy/docker/vps.env` from `vps.env.example`; fill values without
   committing the file. Generate independent random values for
   `QSARIFY_PUBLIC_INTERNAL_TOKEN` and `QSARIFY_MODEL_WORKER_TOKEN`.
3. Run the non-mutating preflight from the package root:

   ```powershell
   .\tools\verify-workspace-v2-release.ps1 -EnvFile deploy/docker/vps.env
   ```

4. Back up Supabase and record the backup identifier. Confirm that the V2
   capability flag is still disabled.

## Frontend standalone assets

The Next production build uses standalone output. Before starting the
standalone server, copy the generated assets into its runtime directory:

```powershell
New-Item -ItemType Directory -Force frontend/.next/standalone/.next/static | Out-Null
Copy-Item frontend/.next/static/* frontend/.next/standalone/.next/static -Recurse -Force
New-Item -ItemType Directory -Force frontend/.next/standalone/public | Out-Null
Copy-Item frontend/public/* frontend/.next/standalone/public -Recurse -Force
```

Start it with `node frontend/.next/standalone/server.js` after setting `PORT`.

## Migration order

Apply the twelve Workspace V2 migrations in the order printed by the preflight:
foundation, Studies, plan review, collection jobs, training review, registry,
audit history, public quota, uploaded-model registry, and account-retention
queue, and quota-default alignment. Verify each migration before continuing.

## Controlled rollout

1. Start backend, model worker, training worker, collection worker, cleanup
   worker, and frontend with the VPS Compose profile.
2. Confirm backend health and model-worker health on the internal network only.
3. Run public smoke, accessibility, and authenticated staging E2E tests.
4. Enable `target_modeling_workspace_v2` only after the staging checks pass.
5. Monitor worker heartbeats, public quota rejections, provider cost, disk
   usage, failed jobs, and deployment errors.

## Rollback

1. Disable the V2 capability flag.
2. Apply the registry/public-quota operational rollback files to disable public
   inference and quota execution without deleting history.
3. Stop new worker claims; cancel or drain active jobs through the lifecycle.
4. Preserve Studies, datasets, artifacts, manifests, audit history, and the
   database backup. Do not delete runtime storage during an incident.

The ordered V2 migrations were applied to the configured Supabase project on
2026-09-14 after a read-only target check and post-migration schema/RLS/
Realtime verification. VPS application deployment, production secret changes,
and feature-flag enablement remain operator actions and were not performed.
