# Phase 1 Implementation Record

Date: 2026-09-11  
Status: Historical Phase 1 snapshot. For the current implementation state, see `CURRENT_IMPLEMENTATION_STATUS.md`.

## Implemented

- Added `scripts/migrations/20260911_target_intelligence.sql` with research runs, reports, sources, evidence, targets, scores, uploads, usage, audit tables, defaults, indexes, ownership-aware RLS, relationship checks, and timestamp triggers.
- Added `/api/target-intelligence/capabilities`.
- Added admin-only `/api/admin/target-intelligence/settings` GET/PATCH routes.
- Added Target Intelligence controls to `frontend/components/admin/PlatformSettings.tsx` for feature enablement, access mode, quotas, response-token limit, primary provider selection, and server-side provider status.
- Enforced that provider API keys cannot be submitted to the settings endpoint. They remain deployment secrets.
- Updated the roadmap to prohibit production mock providers.
- Added the real deterministic retrieval service in `backend/services/target_intelligence.py` for Europe PMC, PubMed, UniProt, ChEMBL, OpenAlex, and Crossref.
- Added Flask `/api/target-intelligence/search`, a Next.js proxy, and the initial `/TargetIntelligence` page.
- Added source-aware provenance, reviewed human UniProt normalization, ChEMBL activity availability, independent scores, and conservative direct-literature evidence handling.
- Added authenticated report save/list/read/delete APIs and JSON/Markdown exports backed by the Supabase tables.
- Added the private Storage bucket/policies migration, authenticated literature upload endpoint, and quota-checked durable research-run creation/listing endpoints.
- Added the main-page floating Target Intelligence entry point and private-literature upload control on the Target Intelligence page.
- Added bounded PDF/plain-text/Markdown extraction and a real Supabase REST worker entry point for processing pending runs.
- Added usage-accounting hardening migration with `chat_request` events, admin usage RLS, and a safe 90-day admin usage summary endpoint/view.
- Added durable Supabase-backed analysis quota checks using the configured public/authenticated daily limits, with process-local fallback when Supabase is unavailable.

## Verification

- Frontend ESLint: passed with no warnings/errors.
- Frontend TypeScript check: passed.
- Frontend production build: passed. Existing build-time dynamic-route messages for cookie-dependent routes remain present but do not fail the build.
- Backend tests: `70 passed` after adding usage accounting and durable-quota regression contracts.
- Live smoke test: real public sources returned 2 human reviewed targets, 8 source records, ChEMBL target mappings, and activity counts for an Alzheimer disease query.
- Report schema and benchmark template: parsed successfully before implementation work.

## Not yet complete

- Main, capability, and private-storage migrations have been executed against the hosted Supabase project according to the user’s verification results.
- No OpenRouter key was required for the current phase.
- Worker code is ready but cannot process hosted runs until `SUPABASE_SERVICE_ROLE_KEY` is configured server-side.
- PDF text extraction is implemented locally; wiring uploaded text into worker evidence, PDF export, DOI/PMID/URL intake, and Data Collection handoff remain pending.
- The LLM synthesis layer, provider model allowlist, and independent benchmark review remain pending.
- No manuscript claim should be changed based on this foundation alone.

## Deployment prerequisites for the next phase

1. Execute the migration after the existing auth/admin migrations.
2. Verify hosted RLS policies and private storage configuration.
3. Configure a real OpenRouter deployment secret before live LLM integration.
4. Select and allowlist the first production model in the admin settings.

## Historical-record notice

This file records the initial foundation checkpoint and is intentionally preserved as historical evidence. It is not the current feature status. Consult `CURRENT_IMPLEMENTATION_STATUS.md` and `GAP_CLOSURE_PLAN.md` for the current implementation, verification, and external release gates.
