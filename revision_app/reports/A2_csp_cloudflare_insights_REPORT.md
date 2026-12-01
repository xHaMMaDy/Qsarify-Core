## Summary

The production CSP now permits the Cloudflare Web Analytics script from `https://static.cloudflareinsights.com`.
The existing `connect-src 'self' https:` already permits the HTTPS telemetry POST.
The header unit test, lint and type check passed. The production build compiled, then stopped with `spawn EPERM`.

## Files changed

- `frontend/lib/utils/security.ts` adds the beacon origin to production `script-src`.
- `frontend/__tests__/security.spec.ts` checks the exact production script allowlist and the HTTPS connection directive.
- `revision_app/reports/A2_csp_cloudflare_insights_REPORT.md` records verification and staging acceptance steps.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Normal page such as `/ADPredictModel` | The browser blocked the beacon script. | The middleware policy permits scripts from the exact beacon origin. | December 1 anonymous live-test review, production header unit test |
| POST to `https://cloudflareinsights.com/cdn-cgi/rum` | Permitted by the HTTPS connection directive. | Still permitted. | Production header unit test |
| `/reviewer-demo.html` | Scripts restricted to self, connections blocked. | Same isolated policy. | Reviewer-demo exception in `frontend/middleware.ts` and path-specific header in `frontend/next.config.mjs` |

## Commands run

Checks used temporary frontend copies excluding dotenv files and reused the installed dependencies.

- `pnpm build` initially failed to resolve Next.js across Windows drives. On the project drive it compiled successfully, then exited 1 during lint/type validation with `spawn EPERM`.
- `pnpm lint` passed with no warnings or errors. `pnpm exec tsc --noEmit` passed.
- An initial Playwright test runner hit `spawn EPERM`. The final test uses Node. `pnpm exec tsc __tests__/security.spec.ts --target ES2022 --module commonjs --skipLibCheck --esModuleInterop --outDir .test-build` followed by `node .test-build/__tests__/security.spec.js` with `NODE_ENV=production` passed, one test.
- `git diff --check -- frontend/lib/utils/security.ts` passed.

## Checks

With Supabase configured, normal page requests pass from `frontend/middleware.ts` through `updateSession` to `addSecurityHeaders`. The Next.js all-routes header rule sets no CSP. The web Space nginx configuration proxies normal pages to Next.js without adding or hiding CSP.

1. Complete `pnpm build` in a worker-enabled environment before promotion.
2. On staging, open DevTools with caching disabled and load `/ADPredictModel`. Inspect the document response for a single enforcing CSP. Verify the exact script allowlist and connection directive shown in the unit test.
3. On a hostname with Cloudflare Web Analytics enabled, use a browser without content blockers. Reload, then navigate away with the Network log preserved. Confirm the beacon script loads, the RUM POST succeeds, and the console reports no CSP violation for either request. If staging lacks beacon injection, repeat this step on the analytics-enabled public hostname after promotion.
4. Load `/reviewer-demo.html` on staging and verify its document still returns `script-src 'self'` and `connect-src 'none'`.

## Open issues

The complete build and hosted browser checks remain unverified. Automatic command review blocked cleanup of the temporary build copies. Exclude `frontend/__tests__/build-d6c55933215543a69237889bb6c6e583/` from the commit and remove it before the next project build. Both temporary copies contain a `node_modules` junction to the real dependencies. Unlink each junction before deleting its copy. The other copy is `%TEMP%/qsarify-a2-dd0570d06c224c7cbdfb13a14283e679/`.

## Manuscript impact

none
