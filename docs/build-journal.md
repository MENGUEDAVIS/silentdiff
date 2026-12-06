# SilentDiff — Technical Build Journal

Living engineering journal documenting design research, Context.dev capability verification, architecture decisions, Pstack reviews, experiments, actual credit consumption, and lessons learned.

---

## Entry 001 — Phase 0: Workspace Audit, Context.dev Verification & Pstack Adaptation (2026-12-06)

### Environment & Git Verification
- **Workspace:** `/Users/jerry/projet dev/silentdiff` (clean directory containing `SilentDiff_Antigravity_Build_Brief.md`).
- **Toolchain:** Node.js `v24.20.0`, pnpm `11.25.0`, npm `12.0.2`, Docker `29.8.1` + Docker Compose `v5.7.0`, `agent-browser` available locally.
- **Git identity:** Verified global identity `MENGUEDAVIS <davis@neftransit.net>` and active `gh` CLI account `MENGUEDAVIS`. Persisted mandatory Git identity rules in `AGENTS.md`.

### MCP Capability Inventory
- **Inspo MCP (`https://inspo.context.dev/mcp`):** Operational. Exposes `search_designs` (returns curated real-world web design references with palette, typography, layout, distinctive traits, weaknesses, and screenshot URLs).
- **Context.dev MCP:** Operational. Exposes 50+ tools covering Monitors (`create-monitor`, `update-monitor`, `delete-monitor`, `get-monitor`, `list-monitors`, `get-monitor-limits`, `run-monitor-now`, `list-monitor-changes`, `get-change`), Webhooks (`list-webhook-deliveries`, `get-webhook-delivery`, `retry-webhook-delivery`, `rotate-monitor-webhook-secret`), Web Data (`web-scrape`, `web-map`, `web-crawl`, `web-search`, `parse-document`), Brand (`web-styleguide`, `get-brand`), and Account (`get-usage`, `get-usage-history`).

### Context.dev Official Docs & Account Limit Findings
- **Actual credit spend in Phase 0:** **0 billable credits** (all checks used official `.md` docs and zero-credit metadata calls `get-usage` / `get-monitor-limits`).
- **Key discovery #1 — Active monitor cap:** The Starter monitor plan caps active monitors at **100**. Launching with a 50-document curated catalogue would consume half of all monitor slots; proposed launching the hosted beta with 25 curated documents + up to 60 custom user monitors until upgraded.
- **Key discovery #2 — Webhook contract verified:** `X-Context-Signature` uses `t=<unix_seconds>,v1=<hex>` (HMAC-SHA256 over `${t}.${rawBody}` keyed with the full `whsec_` monitor secret), 300s replay tolerance, and `X-Context-Id` deduplication. Failed/skipped runs do not emit webhooks, so periodic reconciliation polling is mandatory.
- **Key discovery #3 — Terms of Service:** Promotional/grant credits are provided as-is (Section 4.4); Auto-Topup is enabled by default on paid plans (Section 9). Written confirmation from Context.dev is required before using Ambassador credits for a public hosted service.

### Pstack Adaptation
- Studied upstream `cursor/plugins/pstack` (v0.15.51, MIT License, Copyright 2026 Lauren Tan).
- Native `.cursor-plugin` packaging targets Cursor's `/add-plugin` and custom modes, which are not natively loaded by Antigravity.
- Adapted core engineering workflows into Antigravity's native `.agents/skills/` (`pstack-architect`, `pstack-blast-radius`, `pstack-interrogate`, `pstack-unslop`) with MIT attribution and encoded the mandatory 6-step review gates and GIAN anti-regression rules into `AGENTS.md`.

### Next Step
Complete Phase 1: Inspo design analysis (`docs/DESIGN.md`, `docs/design/references.md`), build original HTML/CSS prototypes (`design/prototypes/`), capture real desktop and mobile screenshots in light and dark mode via `agent-browser`, and present Phase 0 + Phase 1 for owner review.

---

## Entry 002 — Phase 1: Inspo Design Research & Original HTML/CSS Prototypes (2026-12-06)

### Inspo MCP Research
- Executed 3 targeted `search_designs` queries via Inspo MCP (12 sites returned; 6 selected as structural references, 4 rejected explicitly with rationale).
- Selected visual principles documented in `docs/design/references.md` and `docs/DESIGN.md`:
  - White/off-white canvas (`#FFFFFF` / `#F8FAFC`) + royal blue (`#2563EB`) light mode; deep slate-navy (`#0B1120` / `#111827`) + sky-blue (`#60A5FA`) dark mode.
  - 1px hairline borders, ledger-style document rows, monospace SHA-256/UTC metadata, accessible diff markers (`+`/`-`, color + left bar + `aria-label`).

### Original Prototypes & Visual Verification
- Built 3 zero-dependency interactive HTML/CSS prototypes (`design/prototypes/index.html`, `diff.html`, `dashboard.html`) with live EN/FR switching, Light/Dark switching, Unified/Side-by-side diff toggle, and unchanged-context toggle.
- Rendered and captured 7 real browser screenshots via `agent-browser` at `1440x900` (desktop) and `390x844` (mobile) in light/dark and EN/FR.
- **Bug caught by visual inspection:** `.diff-split { display: grid; }` overrode the HTML `[hidden]` attribute, rendering unified and side-by-side views simultaneously. Fixed with `[hidden] { display: none !important; }` and re-verified rendered screenshots.
- **Actual Context.dev credits consumed:** 0 (total cumulative: 0).

---

## Entry 003 — Phase 1 Revision: Company-First UX, Context.dev Live Study & 3 Homepage Directions (2026-12-06)

### Owner Design Review Feedback
- Phase 0 engineering groundwork accepted; Phase 1 v1 prototypes rejected as too austere and overly technical for a public-facing product.
- Key pivot: shift from document-URL-first to **company-first discovery** (domain -> up to 2 categories -> bounded discovery progress -> verified document candidates -> email verification), keep technical proof (SHA-256, UTC timestamps, extractor version) in a collapsible evidence drawer, and redesign mobile navigation and subscription cards.

### Live Reference Study (0 Billable Context.dev Credits)
- Rendered and inspected `https://www.context.dev/`, `https://www.context.dev/monitors-api`, `https://www.context.dev/free-tools`, and `https://inspo.context.dev/` via `agent-browser` and CSS token extraction.
- Identified Context.dev's `Rethink Sans` typography, two-tone black/blue hero headlines, pill CTAs, peripheral blue dot-matrix accents, and floating blue interactive stage frame, plus Inspo's calm obsidian dark-mode palette.

### Revised Deliverables & Browser Verification (`design/v2/`)
- Built 3 genuinely distinct homepage directions (`direction-a-radar-stage.html`, `direction-b-split-signal.html`, `direction-c-editorial-index.html`) plus full interactive `company.html`, `change.html` (human summary first + secondary exact diff + collapsible evidence drawer), and `dashboard.html` (plain-language cards + empty/error states), integrated with the SilentDiff Blue Radar Logo.
- Executed real browser interaction tests via `agent-browser`:
  - Discovery flow: clicking Discover -> loading -> verified candidates (`3` candidates rendered) -> Continue -> Email verification (`emailVisible: true`).
  - Change viewer: Summary tab -> Exact Diff tab -> Evidence drawer expansion verified.
  - Mobile (`390x844`, French): `horizontalOverflow: false` on both landing and dashboard; mobile nav drawer opens cleanly (`mobileDrawerOpened: true`).
- Updated `docs/PLAN.md` and `docs/security/threat-model.md` with bounded company discovery architecture and credit-amplification / domain-spoofing mitigations.
- **Actual Context.dev credits consumed:** 0 (cumulative total: 0).

---

## Entry 004 — Phase 1 v3: Radar Stage Refinement, Real Brand Logos & Multi-Page IA (2026-12-06)

### Owner Review & Pivot Applied
- Locked **Direction A (Radar Stage)** as the sole homepage direction; removed B/C switcher, all demo/prototype banners, and generic AI-generated rounded card grids.
- Removed all em-dashes and en-dashes across product copy.
- Replaced generic before/after boxes with a flat 1px editorial inline comparison showcase (`Compare / Before / After`) paired with a plain-language margin brief.
- Restructured navigation to multi-page product IA: **Discover** (`index.html`), **Companies** (`companies.html`), **Docs** (`docs.html` with dedicated developer BYOK self-hosting section and GitHub link), and **Dashboard** (`dashboard.html` housing personalized Recent Changes & Followed Sources, linking to `change.html`).
- Added printable/editable consolidated copy review sheet (`design/v3/copy-review.html`).

### Real Context.dev Brand API Usage
- Called Context.dev MCP `get-brand` (`maxSpeed: true`) for 5 companies: `stripe.com`, `openai.com`, `github.com`, `anthropic.com`, `notion.so`.
- **Actual Context.dev credits consumed in Entry 004:** **50 credits** (5 x 10 credits; cumulative project total: **50 credits**).
- Verified all 5 official company logos rendered (`naturalWidth > 0`) in real Chromium browser (`agent-browser`), with dark-mode contrast inversion verified.
- Confirmed `get-brand` also returns verified official Terms/Privacy/Pricing links directly for Stripe, OpenAI, and GitHub, reducing future discovery credit cost.

---

## Entry 005 — Phase 2 & Phase 3: Core Scaffold, Strict Quality Gates, Deterministic Domain Engine & Auth-Protected SSR (2026-12-06)

### Architecture & Design Updates
- Added `docs/adr/0002-auth-and-private-operations.md` (passwordless magic-link auth + optional Google OAuth + strict public repo vs private `SilentDiff Control Center` boundary) and `docs/adr/0003-seo-and-i18n-routing.md` (path-based `/en` and `/fr` SSR/SSG, `robots.ts`, `sitemap.ts`, `llms.txt`, `noindex` on `/app`).
- Added revised authenticated dashboard prototype (`design/v3/dashboard-v2.html`) with dedicated application sidebar shell and clearly fictional `Northstar Cloud` / `Horizon Labs` simulation fixtures.

### Phase 2 & 3 Implementation
- Scaffolded Next.js 15 + React 19 + strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), `pnpm` lockfile, ESLint rule forbidding raw `process.env` outside `src/config/`, Docker Compose (PostgreSQL 16 + Mailpit), `.env.example`, and GitHub Actions CI with SHA-pinned actions.
- Implemented centralized validated configuration (`src/config/index.ts`) with strict `literalFlag` parser and build-safe `loadPublicConfig()`.
- Authored PostgreSQL initial schema (`src/db/migrations/0001_initial_schema.sql`) and transactional migration runner (`src/db/migrate.ts`).
- Implemented immutable SHA-256 fixture registry (`src/fixtures/registry.ts`) and pure deterministic domain modules (`url.ts`, `diff.ts`, `subscription.ts`, `webhook.ts`, `discovery.ts`) + HMAC session auth (`src/application/auth.ts`).
- Implemented localized SSR public landing (`/en`, `/fr` without Dashboard link), `robots.ts`, `sitemap.ts`, `public/llms.txt`, auth-guarded `/[locale]/app`, and auth-guarded `/api/app/subscriptions`.

### Real Defects Caught During Verification (Pstack Evidence)
1. **SSRF IPv4-mapped IPv6 bypass:** Node's `URL` parser normalizes `https://[::ffff:127.0.0.1]/` to hex form `::ffff:7f00:1`. Our behavioral SSRF test caught this immediately; updated `isBlockedIpAddress` to decode hex-mapped IPv4 octets and re-verified all 12 SSRF vectors fail closed.
2. **Build-time config boundary:** `next build` sets `NODE_ENV=production` while prerendering static SEO routes (`/robots.txt`, `/sitemap.xml`), triggering our production `SESSION_SECRET` guard. Separated `loadPublicConfig()` (build-safe URL metadata) from `loadConfig()` (runtime secrets).

### Exact Verification Outcomes
- `pnpm lint`: PASS (0 errors)
- `pnpm typecheck`: PASS (0 errors)
- `pnpm test`: PASS (3 test files, 17/17 tests passed)
- `pnpm build`: PASS (9/9 routes)
- Live HTTP/Auth smoke test (`pnpm start`): `/en` 200 (0 Dashboard links), `/fr` 200, `/robots.txt` 200, `/sitemap.xml` 200, `/llms.txt` 200, `/en/app` unauth 307 -> `/en/login`, `/api/app/subscriptions` unauth 401 `UNAUTHORIZED`.
- **Actual Context.dev credits consumed in Entry 005:** 0 (cumulative total: 50 credits).

---

## Entry 006 — Phase 4: Context.dev Adapter, Atomic Budget Ledger, Shared Monitor Coordinator & Signed Webhook Route (2026-12-06)

### Implemented Components
- `src/application/ports.ts`: Narrow `MonitorProvider` port and typed `ProviderError`.
- `src/adapters/monitor-context-dev.ts`: Isolated Context.dev Monitors REST adapter with Zod response validation, request timeouts, and explicit `402 USAGE_EXCEEDED` handling.
- `src/adapters/monitor-fixture.ts`: Deterministic offline demo/test provider (0 external calls, 0 credits).
- `src/application/budget.ts`: `AtomicBudgetLedger` with fail-closed kill switch, unknown-budget protection, active monitor cap, monthly credit cap, and 50%/80%/95% threshold alerts.
- `src/application/monitor-coordinator.ts`: `SharedMonitorCoordinator` deduplicating concurrent requests for the same canonical URL into a single upstream monitor and single credit reservation.
- `src/worker/webhook-processor.ts` & `src/app/api/webhooks/context/[watchId]/route.ts`: Raw-body HMAC-SHA256 webhook verification before JSON parsing, route-keyed monitor lookup, idempotent inbox persistence, and `IdempotentChangeWorker`.

### Verification
- `tests/phase4-provider-webhook-budget.test.ts` proves concurrent monitor sharing, kill switch fail-closed, credit/monitor caps, Context.dev 402 handling, webhook forgery/replay rejection, and idempotent change notification deduplication.
- **Actual Context.dev credits consumed in Entry 006:** 0 (cumulative total: 50 credits).

---

## Entry 007 — Phases 5, 6 & 7: Full Next.js App, BYOK/Bedrock AI, Resend Email, OWASP/CVE Audit & Open-Source Docs (2026-12-06)

### Implemented
- **Full Next.js App Router UI (no static `.html`):** `/[locale]` (Radar Stage + real brand logos + interactive `EditorialShowcase` + BYOK band, 0 Dashboard links for unauthenticated visitors), `/[locale]/companies`, `/[locale]/docs` (full BYOK & AWS Bedrock Haiku/Nova Lite guide), `/[locale]/login` (passwordless + demo-only local login), `/[locale]/app` (dedicated workspace sidebar + Connect Context.dev/BYOK settings), `/[locale]/app/changes/[id]` (deterministic diff from SHA-256 fixtures + technical evidence drawer).
- **BYOK & AWS Bedrock AI Explainer (`src/adapters/ai-explainer.ts`):** Unified adapter supporting AWS Bedrock (`amazon.nova-lite-v1:0` / Claude Haiku), Anthropic, OpenAI, Google Gemini, and xAI Grok with mandatory `verifyCitedSpans` against immutable snapshots and deterministic fallback on hallucination, prompt injection, or provider errors.
- **Bilingual Email Delivery (`src/adapters/email.ts`):** Accessible EN/FR HTML + plaintext renderer with XSS escaping, `ResendEmailProvider` (`Idempotency-Key` + `List-Unsubscribe`), `LocalEmailProvider`, and `IdempotentEmailDispatcher` honoring mid-queue unsubscribes.
- **Supply-Chain & OWASP Hardening:** Ran `pnpm audit`, upgraded `zod` to `4.6.7`, `vitest` to `5.1.2`, and pinned `postcss >= 8.5.18` override -> **`No known vulnerabilities found` (0 critical, 0 high)**.
- **Open-Source Community Docs:** `README.md`, `README.fr.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`.

### Executed Verification Evidence
- `pnpm audit --audit-level=high`: **No known vulnerabilities found**
- `pnpm lint`: **PASS** (0 errors)
- `pnpm typecheck`: **PASS** (0 errors)
- `pnpm test`: **PASS** (5 suites, **29/29 tests passed**)
- `pnpm build`: **PASS** (15/15 static & dynamic routes)
- **Live browser E2E (`agent-browser` on `http://localhost:3000`):**
  - `/en`: `og:title`, `og:description`, `twitter:card`, `canonical`, `hasDashboardNav: false`, `overflow: false`, interactive Discovery clicked (`verifiedCandidatesRendered: 2`).
  - Auth + Cross-Tenant OWASP A01 live check: logged into `/en/app` -> `/api/app/subscriptions/sub_demo_1` returned **`200`**, `/api/app/subscriptions/sub_other_tenant` returned **`403`**.
- **Actual Context.dev credits consumed in Entry 007:** 0 (cumulative total: 50 credits).
