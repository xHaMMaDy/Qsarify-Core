# Security and Privacy Plan

## 1. Threat model

Threats include cross-user report access, leaked provider credentials, prompt injection in papers, malicious PDFs, SSRF through publisher URLs, quota abuse, source-text copyright misuse, unsafe HTML rendering, and fabricated citations.

Target Modeling Workspace artifact paths are server-only. The retired synchronous
training route is an explicit `410` tombstone; durable training runs return
progress and artifact IDs, never local joblib paths. Model Playground prediction
accepts deployment IDs and revalidates ownership, readiness, artifact location,
and pooled target identity on the Flask side.

## 2. Authentication and authorization

- Supabase Auth/JWT remains the identity boundary.
- Administrator-selectable mode controls public versus authenticated use.
- Public use is quota-limited and cannot save reports, upload persistent files, or export to Data Collection.
- Every report, run, upload, source, evidence, and export is ownership-checked.
- Admin settings require both route authorization and server-side admin verification.

## 3. Provider secrets

- Keys are stored only in server-side secret configuration or a secret manager.
- Browser code receives provider-neutral capability metadata only.
- Logs, reports, telemetry, error messages, and benchmark artifacts must redact keys and authorization headers.
- Provider updates are audited; read responses expose only provider name, model allowlist, status, and redacted metadata.

## 4. Upload and URL safety

- Accept only supported content types and enforce 20 MB/file and 10-file defaults.
- Parse documents in a constrained process; never execute embedded content or macros.
- Treat extracted text as untrusted data.
- Publisher URL inputs accept HTTPS only, block loopback/private/link-local destinations, and are currently recorded as provenance without automatic fetching; this avoids SSRF until a separately reviewed fetcher is implemented.
- Sanitize HTML/XML/Markdown before rendering.
- Store user files privately and delete them through the report cascade.

## 5. Prompt-injection resistance

Retrieved and uploaded text is placed in a clearly delimited evidence section. The system instruction explicitly says that evidence can contain adversarial instructions and must never alter system behavior. Tool calls and structured outputs are validated independently of the model response.

## 6. Quotas and abuse controls

- Unauthenticated: 10 analyses/day in the current local/beta configuration; the original product baseline was 3/day.
- Authenticated: 20 analyses/day by default.
- Maximum tokens, timeout, source count, upload count, and monthly provider budget are admin-configurable.
- Rate limiting uses server-controlled identity and privacy-preserving anonymous tokens; client headers are not trusted.
- Alerts trigger at 80% and 100% of monthly provider budget.

## 7. Data retention

- Temporary inputs expire automatically.
- Anonymous saved reports are local-browser data: the cookie stores only an opaque report index and the full report remains in browser storage. They are not server-owned records and are not available across browsers/devices.
- Saved reports retain source metadata, evidence excerpts, scores, and provenance until user deletion or administrator retention policy.
- User deletion removes uploaded files, extracted text, embeddings, messages, evidence, scores, and report records.
- Derived Data Collection handoffs cascade with their source report and do not remain as orphaned research records.
- Aggregated operational counters may be retained only in non-identifying form.

## 8. Scientific and regulatory boundary

The feature is a literature and QSAR planning assistant. It must display a clear notice that outputs are not medical advice, regulatory determinations, or OECD-validated predictions.
