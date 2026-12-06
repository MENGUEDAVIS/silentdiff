# SilentDiff

> **The web changes. Stay ahead.**  
> Open-source web monitoring and compliance-oriented transparency platform for Terms of Service, Privacy Policies, Pricing pages, and API documentation.

[Lire en français (README.fr.md)](./README.fr.md)

## Why SilentDiff exists

Online services frequently update their legal terms, privacy commitments, pricing tiers, and API limits without a notice users see. SilentDiff preserves immutable document snapshots, computes deterministic text diffs first, and optionally adds evidence-cited AI explanations that link directly to the exact before and after passages.

SilentDiff is **not** legal advice and does not certify legal compliance. Observed timestamps are not legal effective dates.

## Quickstart (Demo mode, zero paid keys required)

Prerequisites: Node.js 20+ (tested on Node 24 LTS), `pnpm` 11+, Docker (optional for PostgreSQL/Mailpit).

```bash
git clone https://github.com/MENGUEDAVIS/silentdiff.git
cd silentdiff
cp .env.example .env
pnpm install
pnpm test
pnpm dev
```

Open `http://localhost:3000/en` (or `http://localhost:3000/fr`). With `SILENTDIFF_DEMO_MODE=true`, you can explore the public Radar Stage landing page, browse the verified catalogue, and sign in to the local authenticated workspace using deterministic SHA-256 verified fixtures.

### Running with PostgreSQL and Mailpit

```bash
docker compose up -d
pnpm db:migrate
pnpm dev
```

## Bring Your Own Keys (BYOK) & Production Configuration

Hosted and self-hosted deployments share the exact same open-source codebase:

| Capability | Provider Options | Environment Variables |
|---|---|---|
| Web monitoring | Context.dev Monitors API, Offline Fixture Mode | `CONTEXT_DEV_API_KEY`, `SILENTDIFF_DEMO_MODE` |
| AI explanation (optional) | AWS Bedrock (`amazon.nova-lite-v1:0`, Claude Haiku), Anthropic Claude, OpenAI, Google Gemini, xAI Grok, Disabled | `AI_PROVIDER`, `AI_MODEL`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `AWS_REGION` |
| Email delivery | Resend, SMTP, Local Mailpit | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_URL`, `EMAIL_FROM` |

## Architecture Overview

```mermaid
flowchart LR
  User["Visitor / Subscriber"] --> Next["Next.js App Router (EN/FR SSR + Auth /app)"]
  Next --> Domain["Pure Domain Engine (SSRF, Diff, Lifecycle, HMAC)"]
  Next --> PG["PostgreSQL (Migrations, Inbox, Outbox, Budget Ledger)"]
  Next --> Context["Context.dev Monitors API"]
  Context -- "Signed Webhook (HMAC-SHA256)" --> Next
  PG --> Worker["Idempotent Change Worker"]
  Worker --> AI["Optional BYOK / Bedrock Explainer (Span-Verified)"]
  Worker --> Mail["Resend / SMTP Bilingual Alerts"]
```

## Quality Gates & Verification

```bash
pnpm lint       # Strict ESLint (forbids `any`, `as never`, and raw `process.env` outside `src/config/`)
pnpm typecheck  # TypeScript strict + noUncheckedIndexedAccess
pnpm test       # Vitest behavioral, SSRF, HMAC webhook, budget, prompt-injection & cross-tenant tests
pnpm build      # Production Next.js build
```

## Security, Contributing & License

- Responsible vulnerability disclosure: [SECURITY.md](./SECURITY.md)
- Contributing guidelines: [CONTRIBUTING.md](./CONTRIBUTING.md)
- Code of conduct: [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- Changelog: [CHANGELOG.md](./CHANGELOG.md)
- Engineering rules: [AGENTS.md](./AGENTS.md)
- Proposed license: **Apache-2.0** (pending final owner confirmation before public release).
