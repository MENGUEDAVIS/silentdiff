# ADR-0001: Single-Codebase TypeScript Architecture & PostgreSQL Durable Worker

**Date:** 2026-12-06  
**Status:** Proposed (Phase 0)

## Context

SilentDiff must ship as a genuinely usable open-source self-hosted application (one-command Docker Compose, local demo mode with zero paid keys) while sharing the exact same application core for a future limited public beta hosted on AWS. It requires strict relational invariants (atomic quota reservations, unique active monitor per canonical source config, idempotent webhook inbox, transactional notification outbox), deterministic diffing, and clean separation between pure domain logic and external providers.

## Decision

1. **Single TypeScript codebase (Next.js App Router + dedicated Node worker entrypoint):**
   - Avoids premature microservices or multi-package monorepo ceremony.
   - Strict `tsconfig.json` (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true` where compatible).
   - Package manager: `pnpm` (v11 installed locally) with pinned lockfile.
   - Module layout:
     - `src/domain/`: pure types, state machines, URL canonicalization, deterministic normalization/diffing, span verification, quota/expiry policies (zero I/O, injected clock).
     - `src/application/`: use cases and port interfaces (`MonitorProvider`, `SnapshotStore`, `EmailProvider`, `ChangeExplainer`, `Clock`).
     - `src/adapters/`: concrete implementations (`postgres`, `context-dev`, `fixture-provider`, `storage-local`, `storage-s3`, `email-local`, `email-resend`, `ai-explainer`).
     - `src/config/`: the **only** module permitted to read `process.env`, validated once via Zod + typed `literalFlag` parser.
     - `src/i18n/`: complete EN and FR message catalogs with typed keys (no concatenated fragments).
     - `src/worker/`: durable PostgreSQL job poller (`SELECT ... FOR UPDATE SKIP LOCKED`) handling baseline capture, diffing, AI analysis, email dispatch, expiry transitions, and provider reconciliation.
     - `src/app/`: Next.js App Router pages and API route handlers.

2. **PostgreSQL as both primary store and durable job/inbox/outbox queue:**
   - Eliminates Redis/SQS as a mandatory dependency for self-hosting.
   - Guarantees transactional atomicity: inserting a `Snapshot` + `Change` + `NotificationOutbox` job happens in one ACID transaction.
   - Database `UNIQUE` constraints enforce idempotency (`webhook_inbox.provider_event_id`, active monitor per `config_fingerprint`, active subscription per `(owner_id, source_id)`).

3. **Content-addressed immutable snapshots behind `SnapshotStore`:**
   - Raw/normalized payloads stored by SHA-256 digest on local disk (`./data/snapshots`) or S3; metadata and hashes stored in PostgreSQL.

4. **Deterministic diffing first, AI second:**
   - Context.dev `page` monitors run in `exact` mode (1 credit/run).
   - SilentDiff normalizes extracted text with versioned extractor rules, computes section/paragraph/line diffs deterministically, and invokes the AI explainer only on confirmed substantive changes, validating every cited span against the immutable snapshots.

## Alternatives Considered

- **Alternative A: Separate Fastify API + Vite SPA + BullMQ/Redis:** Rejected for MVP because it adds a second build/deploy unit and a Redis dependency for self-hosters while offering no benefit over Next.js + PostgreSQL `SKIP LOCKED` at SilentDiff's scale.
- **Alternative B: AWS Serverless-first (Lambda + SQS + DynamoDB):** Rejected because DynamoDB weakens relational unique/transactional invariants and diverges from the self-hosted open-source core.

## Consequences

- **Positive:** One Docker Compose stack, one database, identical behavior in dev/CI/self-hosted/AWS, easy fresh-clone onboarding.
- **Trade-off:** PostgreSQL job polling is designed for tens to hundreds of jobs/minute, not millions/second — entirely appropriate for daily document monitoring. If scale ever demands SQS, the `JobQueue` port isolates the swap cleanly.
