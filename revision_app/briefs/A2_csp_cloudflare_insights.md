# A2_csp_cloudflare_insights: allow the Cloudflare Web Analytics beacon in the production CSP

On qsarify.com the browser console shows:
`Loading the script 'https://static.cloudflareinsights.com/beacon.min.js/…' violates the following Content Security Policy directive: "script-src 'self' 'unsafe-inline' 'unsafe-eval'"`.
The author chose to allow it in the site's CSP rather than disable Web Analytics.

1. In `frontend/lib/utils/security.ts`, the production CSP (around line 22) needs `https://static.cloudflareinsights.com` added to `script-src`. Add only that host. No wildcards, and no broader `https:`.
2. The beacon also posts to `https://cloudflareinsights.com/cdn-cgi/rum`. Check that `connect-src` allows it; the current value `'self' https:` should already. Change nothing else unless it is required.
3. Find where this header is applied: middleware, `next.config.mjs` headers, or the nginx config in `deploy/huggingface/web/`. Confirm no other CSP header overrides it for normal pages. The strict CSP in `next.config.mjs` around line 40 serves a separate path (check which); leave it unchanged unless it covers normal pages.
4. Add or adjust a unit test if CSP tests exist. Run `pnpm build`.
