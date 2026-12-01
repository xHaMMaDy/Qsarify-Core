# Target Modeling Workspace — Local Security and Cost Evidence

Date: 2026-09-12  
Scope: local/beta source tree, production frontend bundle, configured beta
Supabase project, and fixture-labelled E2E workflows.

## Secret and private-data scan

Command used:

```powershell
rg -l --hidden --glob '!frontend/node_modules/**' --glob '!backend/.venv/**' \
  --glob '!frontend/.next/**' --glob '!**/*.map' \
  'OPENROUTER_API_KEY|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_DB_URL|sk-or-v1-|ANTHROPIC_API_KEY|AZURE_OPENAI_API_KEY' \
  frontend/app frontend/components backend/services backend/app.py docs/target-intelligence
```

Results:

- Provider/service-role names occur only in server-side adapters, admin
  configuration boundaries, or documentation; no provider-key literal or
  `sk-` literal was found in source.
- `NEXT_PUBLIC_*` secret declarations in the frontend: `0`.
- The actual `SUPABASE_SERVICE_ROLE_KEY` value in `backend/.env` was not found
  in `frontend/.next/static`.
- The public Supabase anonymous key appears in 5 browser bundle files, as
  expected for the public client configuration; it is not a service-role key.
- Uploads, prompts, private report content, and local artifact paths remain
  outside the workspace Model Playground response contract.

## Runtime quota and cost audit

Read-only beta audit results:

```text
public_daily_analyses=50 (historical beta snapshot; current release default is 10)
authenticated_daily_analyses=20
access_mode=public
enabled=true
latest_usage_rows_sampled=100
latest_usage_cost_sample_total=0.9201866
training_runs_sampled=3
training_expected_cost_total=0
training_status_counts=completed:2,failed:1
```

The usage cost is explicitly labelled as the latest 100-row sample, not a
claim about all-time billing. Production budget alerts and distributed quotas
remain open release gates.

## Evidence from authenticated fixtures

- Lifecycle fixture: owner-scoped cancellation and retry passed.
- Classification fixture: metric review and deployment/prediction path passed.
- Regression fixture: RMSE/MAE/R² review passed.
- Deployment contract fixture: invalid-ID, missing-confirmation, and
  unapproved-artifact paths passed.
- Cross-user isolation fixture: user A could not read, cancel, or create runs
  in user B's workspace.
- Fixture users and dependent rows were removed in verified ownership order.
- No provider call was made by the fixture-only training and contract paths.
- Production image build completed locally: frontend `333 MB`, backend and
  worker `2.56 GB` each. The size is primarily the pinned RDKit/scientific ML
  stack; the CPU Docker install omits the transitive CUDA NCCL package while
  retaining the pinned XGBoost wheel.
- Lightweight personal-PC Compose profile builds slim source-mounted images and
  persists dependency volumes so packages are downloaded once and reused. The
  local dev images are approximately `320 MB` frontend and `298 MB` backend/
  worker.
- VPS bootstrap images were also built successfully at approximately `320 MB`
  frontend and `298 MB` backend/worker; they contain source and base runtime,
  while dependency installation is intentionally deferred to first VPS start.
- Docker Compose configuration validates with server-only credentials confined to
  backend/worker services; the frontend service has no service-role or provider
  key environment entry.
- Local Docker images built successfully for `docker-frontend`,
  `docker-backend`, and `docker-training-worker`. Temporary frontend and
  backend container smoke checks returned HTTP 200; the worker CLI help command
  also ran successfully. The containers were removed after smoke testing.
- All 10 `20260912_target_modeling_*.sql` migrations contain explicit rollback
  notes; the preparation migration's column rollback is now documented.
- The sanitized source ZIP contains zero disallowed runtime/build/log entries
  and zero service-role/provider-key values; its external SHA-256 checksum
  matches the archive.

## Remaining security/operations gates

- Production-topology authenticated isolation audit; local cross-user isolation
  is covered by a dedicated non-production fixture.
- Production queue resource limits, monitoring, and alerting.
- Provider budget alerts from real billing data.
- Scientific benchmark cases and independent expert review.

## 2026-09-14 production gate update

- The configured production Supabase project now has separate durable report
  chat quotas: 30/day anonymous and 100/day authenticated. Existing public
  search quota configuration was preserved at 50/day.
- The VPS has independently generated server-only public/internal and model
  worker tokens; the worker health and token boundary checks passed without
  printing token values.
- The Windows VPS runs the model worker as a supervised loopback service, but
  it does not have Docker/container isolation. The dedicated no-network
  container gate therefore remains open.
- A retention cleanup dry-run completed with no due items and no mutation.
  Backup/restore rehearsal and provider billing alert delivery remain open.
