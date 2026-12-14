# Contributing to SilentDiff

Thank you for your interest in contributing to **SilentDiff**. Whether you are fixing a bug, improving accessibility, refining French or English translations, adding a provider adapter, or strengthening security tests, this guide explains how to work cleanly in this repository.

## 1. Local Development Setup

### Prerequisites
- Node.js 22 or 24
- `pnpm` 11+
- PostgreSQL 16 for integration tests. Docker Compose can run it locally.

### Initial Setup

```bash
git clone https://github.com/MENGUEDAVIS/silentdiff.git
cd silentdiff
cp .env.example .env
pnpm install
pnpm test
pnpm dev
```

Keep `SILENTDIFF_DEMO_MODE=true` in `.env` during offline development. No paid Context.dev, AI, or email credentials are required to run unit tests or explore the local application.

To include the PostgreSQL tests, use a disposable local `silentdiff_test` database.
The suite creates schemas there. The connection must use `127.0.0.1`.

```bash
docker compose up -d --wait postgres
docker compose exec -T postgres createdb -U silentdiff silentdiff_test
SILENTDIFF_TEST_DATABASE_URL=postgres://silentdiff:silentdiff@127.0.0.1:5432/silentdiff_test pnpm test
```

Create the database once. Both CI and the deployment workflow run this suite.

---

## 2. Engineering Principles & Non-Negotiable Invariants

SilentDiff follows strict structural quality rules documented in [AGENTS.md](./AGENTS.md):

1. **Strict TypeScript:** `strict: true` and `noUncheckedIndexedAccess: true`. Never use `any`, `as any`, `as never`, double type assertions, or `@ts-ignore`. Validate external data from `unknown` with Zod at trust boundaries.
2. **Single Configuration Module:** Only `src/config/` may read `process.env`. Boolean feature flags must use `literalFlag()` (exact `"true"` or `"false"` only). ESLint enforces this rule automatically.
3. **Single Source of Truth:** Do not duplicate URL canonicalization, SSRF validation, text normalization, SHA-256 hashing, state transitions, or translation keys across modules.
4. **Explicit Dependencies & Determinism:** Domain logic under `src/domain/` must remain pure (no network I/O, no hidden global singletons, inject clocks and dependencies explicitly).
5. **Immutable Fixture Registry:** All frozen test fixtures live in `src/fixtures/registry.ts` with mandatory SHA-256 integrity digests verified at load time regardless of order. Never weaken checksum checks to make a test pass.
6. **Behavioral Testing:** Test real observable behavior, database constraints, state transitions, error paths, and security invariants. Never write tests that merely grep source-code text to assert feature flags or implementation details.
7. **Evidence-First Product Rules:** Never fabricate document URLs for unknown domains, never present simulated fixtures as real observed company changes, and never allow monitored web content to act as instructions to an LLM.

---

## 3. Internationalization & Copywriting Standards

- Every user-facing string must exist in **both English and French** inside `src/i18n/messages.ts`.
- French copy must include accurate accents and French typography/punctuation.
- Avoid em-dashes (`—`) in authored UI copy, documentation, emails, and SEO metadata; use periods, commas, colons, or parentheses instead (never modify quoted external legal excerpts).
- Keep primary UI screens approachable to non-technical users; place SHA-256 digests, extractor versions, and low-level telemetry inside collapsible technical evidence drawers.

---

## 4. Security & Privacy Review Checklist

Before submitting any pull request touching URLs, authentication, webhooks, AI prompts, or user data:

- [ ] **Access Control (OWASP A01):** Private routes and APIs verify the signed session and `ownerUserId` on the server.
- [ ] **SSRF (OWASP A10):** Any external URL passes `validateAndNormalizePublicUrl()` and blocks loopback, private, link-local, metadata, and hex-mapped IPv6 addresses.
- [ ] **Webhooks:** Signatures are verified over raw request bytes (`arrayBuffer`) before JSON parsing using constant-time comparison and replay tolerance.
- [ ] **XSS & Prompt Injection:** Untrusted page content is escaped when rendered in HTML/emails and strictly separated from system instructions; AI citations are verified with `verifyCitedSpans()`.
- [ ] **Secrets & Logs:** No real tokens, API keys, account balances, or raw user email addresses appear in code, tests, screenshots, or logs.

---

## 5. Git Workflow & Commit Conventions

1. Create a focused branch from `main` (e.g., `feat/context-oauth`, `fix/ssrf-redirect-check`, `docs/bedrock-guide`).
2. Keep commits small, atomic, and independently tested.
3. Follow **Conventional Commits**:
   - `feat:` new user-facing capability
   - `fix:` bug fix (include a regression test that fails before the fix)
   - `security:` security hardening or vulnerability fix
   - `refactor:` behavior-preserving code cleanup
   - `test:` test additions or improvements
   - `docs:` documentation updates
   - `chore:` tooling, CI, or dependency maintenance

---

## 6. Pull Request Verification Gates

Every pull request must pass all automated checks locally before review:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm audit --audit-level=high
pnpm build
```

In your pull request description, include:
- **Intent:** What problem this change solves and what constraints apply.
- **Verification:** Exact commands executed and their real outcomes (plus desktop/mobile screenshots for UI changes).
- **Blast Radius & Residual Risks:** Affected routes, migrations, backward compatibility, and any known limitations.

Never claim a test or visual check passed unless you actually executed it.
