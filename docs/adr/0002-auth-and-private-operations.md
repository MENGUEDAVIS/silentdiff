# ADR-0002: Authentication Strategy & Public/Private Operations Boundary

**Date:** 2026-12-06  
**Status:** Accepted for Phase 2 Implementation

## 1. Authentication Evaluation (Passwordless Email + Optional Google OAuth)

| Criterion | Passwordless Email Magic Link | Google OAuth 2.0 (OIDC) |
|---|---|---|
| **Security** | High-entropy 256-bit single-use token stored as SHA-256 hash, 15-minute TTL, bound to normalized email, rate-limited per IP and per email. No password reuse risk. | Strong phishing-resistant identity with MFA on Google account. Requires strict `state`, PKCE, and verified `email_verified: true` check. |
| **Operational complexity** | Minimal. Reuses existing Resend/SMTP email infrastructure required for change alerts. Works out of the box in self-hosted mode. | Moderate. Requires Google Cloud Console OAuth credentials, redirect URI maintenance, and optional config for self-hosters. |
| **Cost** | $0 incremental (within Resend free tier / self-hosted SMTP). | $0 incremental. |
| **User experience** | Universal (works for any personal or corporate email; doubles as email ownership verification required before monitor activation). | Fastest 1-click sign-in for Google users. |

### Decision
- **Primary universal auth (all deployments):** Passwordless email magic links (`POST /api/auth/request-link` -> `GET /api/auth/verify?token=...`) issuing an `HttpOnly`, `Secure`, `SameSite=Lax` signed session cookie backed by a revocable PostgreSQL `sessions` table.
- **Secondary optional auth (configurable via `src/config/`):** Google OAuth (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`), disabled cleanly when unset so self-hosters never need Google Cloud credentials.
- **Preserving pre-auth discovery state:** When an unauthenticated visitor discovers documents on the landing page and clicks "Continue", the selected candidate IDs are stored in a short-lived server-side `discovery_drafts` record (30-minute TTL) referenced by an opaque draft token carried through the login/verification flow. After authentication, the user lands in `/app/onboarding/confirm` to finalize activation.
- **Server-side enforcement:** Every `/[locale]/app/*` page and `/api/app/*` endpoint enforces session authentication and strict `user_id` ownership checks on the server. Hiding navigation links on public pages is never treated as access control.

## 2. Public Repository vs Private Hosted Operations (`SilentDiff Control Center`)

### Public Open-Source Repository (`silentdiff`)
Contains the complete, uncrippled application:
- Public marketing site, localized SEO, public company catalogue, docs.
- Authenticated user workspace (`/app/*`).
- Monitoring engine, deterministic diff, evidence-grounded AI explainer, Context.dev adapter, Resend/SMTP adapters, PostgreSQL migrations, Docker Compose.
- Essential self-hosted instance administration (scoped to instance owner: monitor health, pause/resume, budget cap, catalogue seed).

### Private Hosted Operations Repository (`silentdiff-control-center`, separate future repo)
Never committed or distributed inside the public repository. Operates the hosted service via authenticated internal APIs or shared read/write contracts:
- Curated source registry with CSV/JSON import preview, URL verification, duplicate detection, and publication approval.
- Hosted user metrics (registered vs verified vs active users by defined window), abuse detection, and account suspension.
- Provider quota reconciliation, multi-provider cost ledger, auto-top-up risk guardrails, and global emergency kill switch.
- Strict RBAC with mandatory MFA for production administrators and immutable audit logs.
