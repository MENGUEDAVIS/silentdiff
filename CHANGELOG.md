# Changelog

All notable changes to SilentDiff are documented in this file.

## [0.1.0-alpha] - 2026-12-06

### Added
- Localized Next.js 15 App Router application (`/en`, `/fr`, `/[locale]/companies`, `/[locale]/docs`, `/[locale]/login`, `/[locale]/app`, `/[locale]/app/changes/[id]`).
- Full SEO foundation: `robots.ts`, `sitemap.ts`, `public/llms.txt`, canonical URLs, reciprocal `hreflang` (`en`, `fr`, `x-default`), Open Graph, X Cards, and JSON-LD.
- Pure deterministic domain engine: SSRF-safe URL canonicalizer, `norm-v1.0` normalizer, SHA-256 snapshot hashing, LCS diff engine, subscription lifecycle state machine, and Context.dev HMAC-SHA256 webhook verifier.
- Context.dev Monitors REST adapter, deterministic offline Fixture provider, atomic budget ledger with kill switch, and concurrent shared-monitor coordinator.
- BYOK AI explainer supporting AWS Bedrock (Amazon Nova Lite / Claude Haiku), Anthropic Claude, OpenAI, Google Gemini, and xAI Grok with mandatory span verification and deterministic fallback.
- Bilingual EN/FR email alert renderer, Resend adapter, local mail adapter, and idempotent dispatcher honoring mid-queue unsubscribes.
- PostgreSQL 16 schema migrations, Docker Compose stack, GitHub Actions CI, and comprehensive Vitest behavioral/security suite.
