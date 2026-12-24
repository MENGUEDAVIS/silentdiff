> **Context.dev supports this work** through its ambassador program. The program provides credits for document discovery and monitoring. New Context.dev accounts get **25% off for 6 months** with the code `DAVIS25OFF` or [this link](https://link.context.dev/davis-jerry).

<p align="center">
  <img src="./public/logo.png" alt="SilentDiff Logo" width="260" />
</p>

<h1 align="center">SilentDiff</h1>

<p align="center">
  <strong>Track changes to a public document</strong><br/>
  SilentDiff keeps the text of the pages you follow and shows the lines that were added or removed.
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

When a service changes its terms or the price of an API, you may need the wording that was there before. SilentDiff keeps both texts so you can review the changed lines in a private workspace.

Enter the company's domain, select up to two topics and confirm the pages to follow. If the right document is missing, you can supply its public HTTPS URL. The first complete reading establishes a baseline. People watching the same URL share the check. Each subscriber can choose an alert language, pause monitoring or renew a watch. The default term is 30 days.

**Watching a page but getting no email?** Check the last successful reading and the next estimated check in your workspace. The first reading establishes a baseline. If a check fails, SilentDiff keeps the last complete text and shows when it will try again. After two consecutive automated failures, subscribers who opted into email can receive a separate warning about the interruption.

Email alerts are off at signup. You can enable them for all your watches when you successfully add a page or under **Profile & Settings**. Choose **Send a test email** to check delivery to your verified address. You can request one every ten minutes without changing your preferences.

SilentDiff saves normalized text and SHA-256 fingerprints. You can review a diff with AI turned off. An optional summary can accompany the email. The software checks quotations against the diff, but cannot establish why a publisher made a change or guarantee an interpretation.

**How far back can you look?** Monitoring starts with the first successful observation. Joining an existing watch does not grant access to previous alerts. Our [case study of X's terms](./docs/X_REAL_WORLD_CASE_STUDY.md) explains why earlier versions still require a separate investigation. Times are recorded in UTC. A contract may take effect on another date. SilentDiff does not provide legal advice.

The [product audit](./docs/PRODUCT_CAPABILITIES_AUDIT.md), [history assessment](./docs/HISTORICAL_MONITORING_ASSESSMENT.md) and [technical roadmap](./docs/TECHNICAL_ROADMAP.md) cover the tests, limitations and cost assumptions. These reports are in French.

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
- **Node.js** 22.13+ or 24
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

### 3. Enable Sign in with Google

Password sign-in remains available. To offer **Continue with Google** on the English and French sign-in and registration screens, create an OAuth Web application client. Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in your server's private configuration, then set `ENABLE_GOOGLE_OAUTH=true`. Register `http://localhost:3000/api/auth/google/callback` exactly for development. The button stays hidden in demo mode or when configuration is incomplete.

On first use, Google sign-in creates a regular account if registration is open. If you already use SilentDiff with that email address, sign in as usual and link Google under **Profile & Settings**. Your watches stay with your existing account. The [setup guide](./docs/GOOGLE_AUTH_SETUP.md) covers redirect URIs, migration 0012 and the validation procedure. A tester reached the dashboard with a real Google account both locally and on the hosted instance, then confirmed receiving the email requested through the hosted profile.

### 4. Review the terms and policies before going public

Visitors can read `/en/terms`, `/en/privacy` and `/en/cookies` without signing in. French versions are available under `/fr/`. These pages describe the service at `silentdiff.ndjanajerry.com`. If you host your own instance, set [your operator and contact details](./src/i18n/legal.ts) and adapt the [English](./src/i18n/legal.en.ts) and [French](./src/i18n/legal.fr.ts) texts to your providers, retention periods and users’ rights.

### 5. Recover or delete an account

If your account was transferred without a password, choose **Forgot password** and enter the address you registered with. The link lasts one hour. Setting a password confirms your address, signs out previous sessions and keeps your watches and alert settings. Check your email preferences under **My Watched Pages**. Turning off alerts cancels queued mail. Turning them back on applies to future changes.

To close your account, choose **Profile & Settings → Delete my account**. Request a code, enter it in the same session and confirm permanent deletion. You have ten minutes and five attempts. Other subscribers keep their watches and shared public snapshots. This requires PostgreSQL, a current database-backed session and working account mail. Configure Resend for a public instance. The local inbox is for tests.

## How each page is read

SilentDiff looks through the catalogue and links published on the company's site. [Context.dev](https://www.context.dev/) can help discover additional documents and signals changes to monitored pages. SilentDiff then reads the URL over HTTPS and compares its text with the last complete reading. A rejected capture leaves that baseline intact.

New monitors check daily. The worker wakes up about five minutes after each cycle to process outstanding work. Documents that require JavaScript, PDFs and country-specific variants may be missed. Menus and cookie banners can introduce noise in the comparison.

**Using [Context.dev Change Detection](https://docs.context.dev/scrape/changes).** Run `pnpm db:migrate`, configure `CONTEXT_DEV_API_KEY` and set `ENABLE_CONTEXT_CHANGES=true` for the web server and worker. Keep one scheduler running. The default is `false`. New watches without a remote monitor then use `/web/scrape` with `formats.changes` and a separate history for each shared source. Existing monitors retain their webhooks with no additional paid check.

The scheduler reserves at most one credit per active URL per UTC day. [Change detection is included in the scrape price](https://docs.context.dev/account/credits). Context.dev retains a copy of the page text. The admin view shows the last provider signal and line counts when available. SilentDiff always compares the publisher’s page directly. A change signal with no local difference triggers another direct check after five minutes at no extra Context.dev cost. Direct checks continue when the service is unavailable, the budget runs out or the flag is switched off for previously scheduled watches.

---

## Bring Your Own Keys (BYOK)

When you self-host SilentDiff, you manage the keys and usage limits for the services you enable.

| Layer | Supported Providers | Environment Variables |
|---|---|---|
| **Optional Google sign-in** | Google OpenID Connect, Web client | `ENABLE_GOOGLE_OAUTH`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` |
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
  Visitor["Visitor or subscriber"] --> Next["Next.js 15, EN and FR"]
  Next --> Identity["Password, Context.dev or optional Google OIDC"]
  Next --> PG["PostgreSQL 16, account and watch data"]
  Next --> Context["Context.dev monitors"]
  Context -- "Signed webhook" --> Next
  Next --> Read["HTTPS reader, capture checks and text diff"]
  Worker["Scheduled worker"] --> Read
  Read --> PG
  PG --> Delivery["Recipients and retries"]
  Delivery --> AI["Optional summary per language"]
  Delivery --> Mail["Resend alerts"]
```

### Repository Layout

```text
src/
  domain/        Pure deterministic logic (URL/SSRF, LCS diff, subscription FSM, webhook HMAC, discovery)
  application/   Ports, session auth, atomic budget ledger, shared monitor coordinator, authorization store
  adapters/      HTTPS reader, Context.dev, Google OIDC, fixtures, BYOK/Bedrock AI explainer, Resend/local email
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

See [SECURITY.md](./SECURITY.md) and [AGENTS.md](./AGENTS.md) for project rules. The [audit](./docs/PRODUCT_CAPABILITIES_AUDIT.md) describes their current coverage and outstanding risks.

- User sessions are signed and new persistent user sessions can be revoked. Private comparisons check membership at detection time.
- The HTTPS reader checks URLs and DNS results before each connection and redirect.
- Context.dev webhook verification uses the raw body, HMAC-SHA256, a five-minute tolerance and delivery IDs.
- Content received from monitored pages is treated as untrusted. A deterministic summary is available if the model output fails validation.
- Server configuration lives under `src/config/`.

### Verification Commands

```bash
pnpm format:check               # Prettier
pnpm lint                       # ESLint strict + process.env boundary guard
pnpm typecheck                  # TypeScript strict + noUncheckedIndexedAccess
pnpm test                       # Vitest behavioral, security, and concurrency suites
pnpm audit --audit-level=high   # Supply-chain dependency audit
pnpm build                      # Production Next.js build
```

To include the integration suites, use a disposable PostgreSQL database named `silentdiff_test` on `127.0.0.1` and export its connection URL as `SILENTDIFF_TEST_DATABASE_URL`. Vitest skips the PostgreSQL suites when it is unset. Google tests use local test keys.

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
