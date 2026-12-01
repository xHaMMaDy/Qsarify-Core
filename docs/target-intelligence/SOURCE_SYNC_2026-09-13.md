# Source synchronization record — 2026-09-13

## Input

Incoming archive:

`D:\AI Agents\VS Code\qsarify-production-source-updated-2026-09-13-115439.zip`

The archive root was `Qsarify.com/`. It contained a server checkout snapshot,
including credentials and generated test output, rather than a sanitized source
package.

## Applied

- 634 safe incoming files were applied to the local workspace.
- Backend source changes include broader provider-limit classification and
  improved disease/phenotype query extraction.
- Frontend source changes include the incoming auth/site-status/onboarding
  routes and components, async-compatible route-handler call sites, and the
  additional `e2e-tests/` suite.
- Incoming SQL files were copied into `scripts/migrations/` but were not
  executed against Supabase as part of a source-only synchronization.
- The incoming onboarding raw `<img>` was converted to `next/image` with
  explicit dimensions and `unoptimized` behavior for user-supplied avatar URLs.

## Deliberate exclusions and preserved files

- `backend/.env`, `frontend/.env.local`, and `e2e-tests/.env.test` were not
  copied.
- Playwright reports/results, logs, session state, `.next`, `node_modules`,
  Python environments, uploads, runtime data, and backend model caches were not
  copied.
- `frontend/rebuild.bat` was not copied because it contains a
  server-machine-specific Administrator path and NSSM command.
- `frontend/app/page.backup.tsx` and the incoming generated `next-env.d.ts`
  were not copied.
- The incoming `frontend/next.config.mjs` was not copied because it enables
  `typescript.ignoreBuildErrors`; the local strict build configuration is
  retained.
- The incoming async `frontend/lib/supabase/server.ts` was not copied. This
  checkout remains on its verified Next 14-compatible synchronous factory;
  awaiting that factory is safe in the incoming callers and does not require a
  framework-wide async migration.
- The duplicate old `frontend/app/auth/callback/page.tsx` was removed after the
  incoming `frontend/app/auth/callback/route.ts` was applied; Next cannot build
  both at the same `/auth/callback` path.

## Verification

- Safe-source comparison: `unapplied_safe_differences=0`.
- Backend suite: `119 passed`.
- Frontend ESLint: passed with no warnings/errors after the avatar fix.
- Frontend TypeScript: passed.
- Frontend production build: passed with existing unrelated dynamic-route
  warnings from authenticated cookie/header routes.
- The incoming server directory referenced by `frontend/rebuild.bat`
  (`C:\Users\Administrator\Desktop\Server\Qsarify.com`) does not exist on
  this machine; no remote/server filesystem was modified.
- No production/VPS deployment or Supabase migration execution was performed.
- Local health after synchronization: `/TargetModelingWorkspace`,
  `/api/site-status`, and `/api/chembl-status` returned `200`; `/auth/callback`
  returned the expected unauthenticated `307` redirect.

## Editing/deployment note

The local checkout now matches the incoming archive’s safe source content. A
new sanitized package is available for server transfer:

`release/qsarify-production-source-synced-final-2026-09-13.zip`

It contains 587 audited files; its external checksum is stored in
`release/qsarify-production-source-synced-final-2026-09-13.SHA256`. The server
will match it only after the operator applies that package or the safe source
files to the server. Configure secrets independently on each deployment; never
copy the incoming `.env` files into source control.
