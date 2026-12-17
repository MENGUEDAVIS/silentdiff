# SilentDiff — Implementation Plan

**Status:** Draft for Phase 0/1 review (2026-12-06)  
**Owner:** Jerry Davis NDJANA MENGUE

## 1. Product Summary

SilentDiff is an open-source, bilingual (EN/FR) web monitoring and compliance-oriented transparency platform that watches public Terms of Service, Privacy Policies, Pricing pages, and API documentation. It preserves immutable version snapshots, computes deterministic text diffs, and optionally adds evidence-grounded AI explanations that cite exact before/after passages.

Both the self-hosted open-source edition and the future hosted public beta share one TypeScript codebase and one data model.

## 2. Proposed Architecture & Stack

See [ADR-0001](adr/0001-architecture-and-stack.md) for full rationale and alternatives.

- **Runtime & Language:** Node.js 24 LTS, TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), `pnpm`.
- **Web & API:** Next.js (App Router) serving SSR/RSC pages, localized EN/FR routes (`/en/...`, `/fr/...`), REST API routes, and raw-body webhook receiver (`/api/webhooks/context/[watchId]`).
- **Database & Durable Queue:** PostgreSQL 16 with versioned SQL migrations and a PostgreSQL-backed transactional inbox/outbox + job worker (`SKIP LOCKED`). One persistence model across local Docker Compose, self-hosted, and AWS.
- **Snapshot Storage:** Narrow `SnapshotStore` interface with local filesystem adapter (default for self-hosted/dev) and S3-compatible adapter (for AWS/production).
- **Monitoring Provider:** Isolated `MonitorProvider` port with `ContextDevAdapter` (official `context.dev` SDK) and `DeterministicFixtureProvider` (offline demo & test mode, zero paid credentials).
- **Email:** `EmailProvider` port with `ResendAdapter`, `SmtpAdapter` (self-hosted), and `LocalMailAdapter` (demo/Mailpit).
- **AI Explainer (optional):** `ChangeExplainer` port with `DisabledExplainer`, `DeterministicMockExplainer`, and configurable `GeminiExplainer` / `BedrockExplainer`. Every quoted span is verified against stored snapshots before persistence; invalid or hallucinated output falls back to deterministic diff.
- **Testing & Quality Gates:** Vitest (unit + PostgreSQL integration + contract tests), Playwright (E2E + responsive visual + axe-core a11y), ESLint (including rule forbidding raw `process.env` outside `src/config/`), Prettier, strict `tsc --noEmit`, GitHub Actions CI.

## 3. Credit Budget & AWS Cost Estimates (Pre-Approval Proposals)

> These are planning estimates, not live commitments. No paid cloud resources or live billable API calls will be made without explicit owner approval.

### Context.dev Credit Budget Proposal

- **Current verified constraint:** Starter monitor tier caps active monitors at **100**.
- **Proposed hosted beta ceiling:** 10,000 credits/month max, hard-capped in local budget ledger.
- **Recommended initial hosted launch mix (fits within 100 monitor limit):**
  - 25 curated public documents (daily checks = ~750 credits/30 days).
  - Up to 60 active custom user monitors (daily checks = ~1,800 credits/30 days).
  - 15 monitor buffer + ~1,000 credit margin for baselines, retries, and rechecks.
  - Total projected monthly burn: ~3,550 credits/month (well under 10,000 credits/month and safely under the 100-monitor limit).
  - Scale curated catalogue to 50 documents once monitor tier limit and Ambassador terms are confirmed.

### AWS Hosted Deployment Estimate (Parity Path: ECS Fargate + RDS + S3)

| Component                    | Baseline Spec (Low-Traffic Beta)    | Est. Monthly Cost (USD) | Notes                                                        |
| ---------------------------- | ----------------------------------- | ----------------------: | ------------------------------------------------------------ |
| ECS Fargate (web + worker)   | 2 tasks x 0.25 vCPU / 0.5 GB RAM    |                ~$18–$22 | Same Docker image as self-hosted; predictable durable worker |
| RDS PostgreSQL               | `db.t4g.micro` Single-AZ, 20 GB gp3 |                ~$15–$18 | Managed backups; eligible for AWS Free Tier if applicable    |
| S3 + CloudFront / ALB        | ALB (~$18) + S3 (<10 GB, <$1)       |                ~$19–$22 | TLS via ACM (free)                                           |
| Secrets Manager + CloudWatch | ~5 secrets + 14-day logs            |                  ~$3–$5 | Strict log retention                                         |
| Resend (Email)               | Free tier (up to 3,000 emails/mo)   |                      $0 | Verify sending domain                                        |
| **Total estimated baseline** |                                     |       **~$55–$67 / mo** | **Before any AWS Activate / Free Tier credits**              |

**Alternative evaluated (Lambda + SQS + EventBridge + Amplify):** Lower idle compute cost (~$25–$35/mo with RDS), but introduces cold-start latency on webhook verification, split deployment pipelines, and divergence from the Docker Compose self-hosted runtime. Deferred unless cost optimization becomes primary after beta validation.

## 4. Phased Implementation Roadmap

| Phase           | Scope                                                                                                                                                                | Exit Gate                                                                       |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **0 (Current)** | Workspace audit, Context.dev API/ToS audit, Pstack adaptation, `AGENTS.md`, `PLAN.md`, `ADR-0001`, `threat-model.md`, `build-journal.md`                             | Owner reviews architecture & open questions; 0 credits spent                    |
| **1 (Current)** | Inspo MCP research, `DESIGN.md`, `references.md`, original HTML/CSS prototypes (landing, diff, dashboard) + real desktop/mobile light/dark screenshots               | Owner reviews visual direction before frontend coding                           |
| **2**           | Project scaffold (Next.js + TS strict + Vitest + ESLint env-guard + Docker Compose + PostgreSQL schema/migrations + immutable fixture registry + CI)                 | Fresh clone passes lint, typecheck, unit, and DB migration tests                |
| **3**           | Deterministic core: URL validator + SSRF guard, normalizer, SHA-256 snapshot store, section/line diff engine, subscription state machine, atomic quota/budget ledger | All domain invariants & concurrency tests pass offline                          |
| **4**           | Context.dev adapter (`context.dev` SDK), signed webhook receiver + durable inbox/outbox worker, monitor sharing/reconciliation, grace-period shutdown                | Contract tests, forged/replayed webhook tests, race tests pass                  |
| **5**           | Full EN/FR, Light/Dark/System UI: landing, public catalogue, URL submit + email verification, subscription dashboard, side-by-side/unified diff viewer, admin panel  | Playwright E2E, WCAG 2.2 AA axe-core checks, responsive screenshots             |
| **6**           | Evidence-grounded AI explainer (with span verification + prompt-injection suite + fallback) and Resend/SMTP bilingual email delivery with durable dedup              | Prompt-injection, hallucination rejection, and unsubscribe-mid-queue tests pass |
| **7**           | Security hardening, independent adversarial interrogation, `README.md` + `README.fr.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, AWS IaC plan              | Fresh-clone demo mode works end-to-end without paid keys                        |
| **8**           | Small owner-approved live Context.dev smoke test (<= 25 credits) and release preparation                                                                             | Real measured telemetry recorded; explicit approval before any deployment       |

---

## 5. Addendum — Company-First Document Discovery Architecture (2026-12-06)

Following the Phase 1 product review, SilentDiff's primary user journey shifts from raw URL entry to **company-first discovery** (with direct document URL submission retained as a secondary advanced option).

### Bounded Discovery Pipeline

1. **Input normalization & validation:** Accept a company name or domain (`stripe.com`), normalize to apex domain, and validate against public DNS/SSRF rules.
2. **Cache-first lookup:** Check PostgreSQL `discovery_cache` (TTL: 7 days) and the curated public catalogue before making any external Context.dev call.
3. **Bounded Context.dev discovery (on cache miss, within hard per-request credit cap <= 4 credits):**
   - Bounded `web-search` first (`site:<domain>` only, max 2 categories and 10 results per category) so official pages on relevant subdomains can be found.
   - `web-map` (1 credit) is a fallback only when search finds no candidates; filter its results by the requested categories.
   - Never invent URLs and never treat search snippets alone as proof of document identity.
4. **Candidate verification:** Verify top candidate URLs (max 6 candidates per discovery request) for HTTP 200 status, canonical redirect target (must remain on official company domain/approved legal subdomain), language/region metadata, and document title.
5. **User confirmation & quota gating:** Present verified candidates with title, category, official URL, plain-language description, locale/region, and whether an active shared monitor already exists. The authenticated user selects up to 3 documents; the server resolves candidate IDs from the persisted catalogue and enforces local and Context.dev monitor limits before creating or reusing an upstream monitor.

### Selected-Page Monitoring Lifecycle

- Discovery candidates are persisted in PostgreSQL. Selecting a candidate calls `POST /api/app/monitors`; submitting a direct HTTPS URL from the dashboard uses `POST /api/app/subscriptions`. Both paths resolve and validate the URL server-side and share monitors by canonical URL.
- Context.dev monitor creation configures signed `change.detected` and `run.completed` webhooks at `APP_BASE_URL/api/webhooks/context/<watchToken>`. The monitor-specific webhook secret is encrypted with `SESSION_SECRET` before it is stored.
- A complete local capture is required as the initial baseline. If capture is incomplete, the source and user subscription are paused and activation is reported as failed rather than claiming that monitoring is active.
- Webhook bodies are verified over their raw bytes before parsing, persisted idempotently, and acknowledged with `204` only after processing or a confirmed processed duplicate. Busy or failed events receive `503` so Context.dev can retry; failed events remain eligible for provider retries and manual replay.
- PostgreSQL migrations `0004_discovered_documents.sql` and `0005_context_monitor_bindings.sql` add the durable discovery catalogue, monitor bindings, baseline state, and webhook inbox fields.
