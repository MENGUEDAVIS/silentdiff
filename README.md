> **Context.dev supports this work** through its ambassador program. SilentDiff uses Context.dev to read pages that change over time. New Context.dev accounts get **25% off for 6 months** with the code `DAVIS25OFF` or [this link](https://link.context.dev/davis-jerry).

<p align="center">
  <img src="./public/logo.png" alt="SilentDiff Logo" width="260" />
</p>

<h1 align="center">SilentDiff</h1>

<p align="center">
  <strong>The web changes. Stay ahead.</strong><br/>
  Open-source web document monitoring and compliance-oriented transparency platform for Terms of Service, Privacy Policies, Pricing pages, and API documentation.
</p>

<p align="center">
  <a href="./README.fr.md">Lire en français</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="#bring-your-own-keys-byok">BYOK &amp; Self-Hosting</a> ·
  <a href="./docs/DEPLOYMENT.md">Deployment</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="./SECURITY.md">Security</a> ·
  <a href="./CONTRIBUTING.md">Contributing</a>
</p>

---

## Overview

Online services routinely revise their terms of service, privacy commitments, pricing tiers, and API limits without sending notices that users see. **SilentDiff** tracks official public documents, preserves immutable SHA-256 verified snapshots, computes deterministic text diffs first, and optionally adds evidence-cited AI explanations that link directly to the exact before and after passages.

SilentDiff is designed around one principle: **make the complexity invisible, not absent.**

- **Company-first discovery:** Enter a company domain (for example `stripe.com` or `openai.com`), select up to two topics, and confirm verified official documents. SilentDiff never fabricates or guesses URLs.
- **Deterministic diff first:** Every change is detected and hashed deterministically before any AI layer runs. If AI is disabled or fails, exact diffs remain intact.
- **Evidence-cited AI explanations (optional):** SilentDiff checks quoted passages against the stored versions. Review the exact changes before relying on a summary.
- **Full hosted & self-hosted parity:** Self-hosted operators run the exact same open-source codebase, including workspace monitoring, budget caps, kill switches, and administration controls.
- **Bilingual & accessible:** Native English (`/en`) and French (`/fr`) server-rendered routes, intentional light and dark themes, keyboard navigation, and WCAG 2.2 AA target.

> **Disclaimer:** SilentDiff reports publicly observed textual changes with UTC observation timestamps. It does **not** provide legal advice, does **not** certify legal compliance, and observed timestamps are not legal effective dates.

---

## Screenshots

<p align="center">
  <img src="./docs/screenshots/app-home-en.png" alt="SilentDiff Radar Stage Landing Page (Light Mode, English)" width="100%" />
</p>

| Public Companies Catalogue (FR) | Authenticated Workspace (EN) |
|---|---|
| ![SilentDiff Companies Catalogue](./docs/screenshots/app-companies-fr.png) | ![SilentDiff Authenticated Workspace](./docs/screenshots/app-workspace-en.png) |

---

## Quickstart

### Prerequisites
- **Node.js** 22 or 24
- **pnpm** 11+
- **Docker & Docker Compose** (for PostgreSQL 16)

### 1. Run locally in Demo Mode (zero paid credentials required)

```bash
git clone https://github.com/MENGUEDAVIS/silentdiff.git
cd silentdiff
cp .env.example .env
pnpm install --frozen-lockfile
pnpm test
pnpm dev
```

Open `http://localhost:3000/en` or `http://localhost:3000/fr`. The demo simulates monitoring and sends no email. It keeps data in memory until restart.

### 2. Run with PostgreSQL 16

In your local `.env`, set `SILENTDIFF_DEMO_MODE=false`, a stable random `SESSION_SECRET`, `DATABASE_URL` and `CONTEXT_DEV_API_KEY`. External discovery and monitoring share the instance’s credits. OAuth verifies the user’s identity.

```bash
docker compose up -d --wait postgres
pnpm exec tsx --env-file=.env src/db/migrate.ts
pnpm dev
```

Run `pnpm exec tsx --env-file=.env src/worker/cli.ts --interval-ms=300000` in a second terminal. `EMAIL_PROVIDER=local` keeps development messages in memory. Configure Resend with a verified sender to receive confirmation links and alerts. See the [deployment guide](./docs/DEPLOYMENT.md) to create an administrator.

---

## Built for the modern web (Context.dev & Capture Quality)

Websites are no longer static documents. Pricing tables, policies, and technical documentation can depend on JavaScript, dynamic APIs, and interactive components.

SilentDiff uses [Context.dev](https://www.context.dev/) as its web intelligence infrastructure (official document discovery, rendered web extraction, scheduled shared monitoring, and OAuth 2.0 PKCE sign-in). SilentDiff remains responsible for preserving observed document versions, evaluating capture quality (`src/domain/capture-quality.ts`), computing deterministic diffs, explaining impact, and notifying users.

- **Disclosure**: Context.dev provides our API credits through its ambassador program.

---

## Bring Your Own Keys (BYOK)

Deploy SilentDiff on your own infrastructure at your own cost using your preferred providers:

| Layer | Supported Providers | Environment Variables |
|---|---|---|
| **Web Monitoring** | Context.dev Monitors API, Offline Fixture Mode | `CONTEXT_DEV_API_KEY`, `SILENTDIFF_DEMO_MODE`, `CONTEXT_DEV_MONTHLY_CREDIT_CAP`, `CONTEXT_DEV_MAX_ACTIVE_MONITORS` |
| **AI Explanation (Optional)** | **AWS Bedrock** (`amazon.nova-lite-v1:0`, Claude Haiku), **Anthropic** (Claude), **OpenAI**, **Google Gemini**, **xAI Grok**, or `disabled` | `ENABLE_AI_EXPLAINER`, `AI_PROVIDER`, `AI_MODEL`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `AWS_REGION`, `AWS_BEARER_TOKEN_BEDROCK` |
| **Email Alerts** | **Resend** or **Local** (in-memory preview) | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` |

### Example `.env` for AWS Bedrock or Self-Hosted BYOK

```bash
# Monitoring engine
SILENTDIFF_DEMO_MODE=false
CONTEXT_DEV_API_KEY=<instance-api-key>
CONTEXT_DEV_MONTHLY_CREDIT_CAP=10000
CONTEXT_DEV_MAX_ACTIVE_MONITORS=85

# AI explanation (choose one: bedrock | anthropic | openai | gemini | grok | disabled)
ENABLE_AI_EXPLAINER=true
AI_PROVIDER=bedrock
AI_MODEL=amazon.nova-lite-v1:0
AWS_REGION=us-east-1
AWS_BEARER_TOKEN_BEDROCK=<bedrock-api-key>

# Email alerts (resend | local)
EMAIL_PROVIDER=resend
RESEND_API_KEY=<resend-api-key>
EMAIL_FROM=alerts@yourdomain.com
```

---

## Before You Agree

On [Before You Agree](./docs/before-you-agree.md), paste a public link or choose a company such as WhatsApp. Pick a question, for example “How is my data used?”, and confirm which pages to read. SilentDiff shows the original passages. Outside demo mode it archives the pages separately from accounts and watches. A paused watch does not block a reading. After confirmation, Context.dev can find and read public pages. The admin dashboard shows the credits used. Optional Bedrock explanations have their own daily limit.

Set `ENABLE_BEFORE_YOU_AGREE=false` to hide the pages. Lightsail enables the reader by default. Other deployments must enable it outside demo mode. Details, limits and the five-minute local check are in [docs/before-you-agree.md](./docs/before-you-agree.md).

## Architecture

```mermaid
flowchart LR
  Visitor["Visitor / Subscriber"] --> Next["Next.js 15 App Router (EN/FR SSR + Auth /app)"]
  Next --> Domain["Pure Domain Core (SSRF, Diff, Lifecycle, HMAC)"]
  Next --> PG["PostgreSQL 16 (Migrations, Inbox, Budget Ledger)"]
  Next --> Context["Context.dev Monitors API"]
  Context -- "HMAC-SHA256 Signed Webhook" --> Next
  PG --> Worker["Idempotent Change Worker"]
  Worker --> AI["Optional BYOK / AWS Bedrock Explainer (Span-Verified)"]
  Worker --> Mail["Resend Bilingual Alerts"]
```

### Repository Layout

```text
src/
  domain/        Pure deterministic logic (URL/SSRF, LCS diff, subscription FSM, webhook HMAC, discovery)
  application/   Ports, session auth, atomic budget ledger, shared monitor coordinator, authorization store
  adapters/      Context.dev monitor adapter, offline fixture adapter, BYOK/Bedrock AI explainer, Resend/local email
  config/        Single validated configuration module (sole reader of process.env)
  db/            Versioned PostgreSQL SQL migrations and transactional migration runner
  fixtures/      Immutable SHA-256 verified fixture registry
  i18n/          Centralized EN/FR message catalogs
  components/    Reusable React UI components (RadarLogo, RadarDiscovery, EditorialShowcase, ThemeToggle)
  app/           Next.js App Router localized public routes, SEO (robots, sitemap), protected /app workspace, API routes
tests/           Behavioral unit, security (OWASP A01/A10/LLM01), concurrency, and contract test suites
docs/            Architecture Decision Records (ADRs), threat model, design system, Context.dev audit, build journal
```

---

## Security & Engineering Standards

SilentDiff enforces strict quality and security invariants from day one (see [SECURITY.md](./SECURITY.md) and [AGENTS.md](./AGENTS.md)):

- **OWASP A01 (Broken Access Control):** Server-side HMAC session validation and strict `ownerUserId` authorization on all `/[locale]/app/*` and `/api/app/*` routes.
- **OWASP A10 (SSRF):** Strict HTTPS validation rejecting userinfo, unsafe ports, localhost, RFC1918/loopback/link-local/CGNAT/cloud metadata IPs (`169.254.169.254`), and hex-normalized IPv4-mapped IPv6 (`::ffff:7f00:1`).
- **Webhook Integrity:** Raw-body HMAC-SHA256 verification (`X-Context-Signature: t=<unix>,v1=<hex>`) with `crypto.timingSafeEqual`, 300-second replay tolerance, and unique `X-Context-Id` deduplication.
- **LLM01 (Prompt Injection):** Monitored content is treated strictly as untrusted data; the application checks citations against the stored snapshots and falls back to the deterministic diff when validation fails.
- **Single Config Module:** ESLint forbids raw `process.env` access outside `src/config/`, forbidding `any` and `as never` across the codebase.

### Verification Commands

```bash
pnpm lint                       # ESLint strict + process.env boundary guard
pnpm typecheck                  # TypeScript strict + noUncheckedIndexedAccess
pnpm test                       # Vitest behavioral, security, and concurrency suites
pnpm audit --audit-level=high   # Supply-chain dependency audit
pnpm build                      # Production Next.js build
```

---

## Design & Attribution

SilentDiff's Radar Stage visual direction was researched using **Inspo by Context.dev** and Context.dev's public design language, then implemented from scratch around SilentDiff's Blue Radar brand mark.

The catalogue bundles publisher icons from [Context.dev Brand](https://www.context.dev/data/logo-api). Each new publisher needs one reviewed icon in `public/logos`. Viewing a page or subscribing never triggers a paid logo lookup. Third-party logos belong to their respective owners and identify the sources being monitored.

---

## Contributing & Community

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) for setup, coding invariants, and pull request requirements.
- Read [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) for community standards.
- Report security vulnerabilities privately via [SECURITY.md](./SECURITY.md).
- Track release history in [CHANGELOG.md](./CHANGELOG.md).
- Licensed under the [Apache License 2.0](./LICENSE).
