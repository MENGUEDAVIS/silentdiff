# SilentDiff — Initial Threat Model

**Date:** 2026-12-06  
**Status:** Baseline (Phase 0 — updated at every security milestone)

> Security review reduces risk; it never guarantees the absence of vulnerabilities. All mitigations below must be backed by automated tests before release.

## 1. Assets

1. **API credentials & secrets:** `CONTEXT_DEV_API_KEY`, per-monitor `webhook.secret` (`whsec_*`), `RESEND_API_KEY` / SMTP credentials, AI provider keys, session/token signing keys, admin credentials.
2. **Context.dev credit balance & monitor quota:** 100 active monitor cap on Starter tier; Auto-Topup billing exposure if unguarded.
3. **Subscriber privacy:** Verified email addresses, custom monitored URLs (private by default), management tokens, notification preferences.
4. **Integrity of historical evidence:** Immutable snapshots, SHA-256 hashes, deterministic diffs, audit trail.
5. **Application availability & internal network:** Host infrastructure, PostgreSQL, AWS metadata endpoints (`169.254.169.254`).

## 2. Actors & Trust Boundaries

- **Unauthenticated visitor:** Can browse public catalogue, diffs, and submit a URL + email for verification.
- **Verified subscriber:** Can manage only their own subscriptions via scoped, short-lived, hashed management tokens or authenticated session; can unsubscribe via one-click signed link.
- **External monitored websites (Untrusted):** Can serve arbitrary HTML, redirects, malicious scripts, prompt injections, zip bombs, or DNS rebinding targets.
- **Context.dev webhook sender:** Authenticated per-monitor via HMAC-SHA256 signature over raw body + timestamp.
- **Admin:** Authenticated via RBAC; manages curated catalogue, global pause/kill switch, reconciliation, and audit logs.

## 3. Attack Scenarios & Mitigations

| # | Threat | Attack Vector | Mitigation (Planned & Required Proof) | Residual Risk |
|---|---|---|---|---|
| 1 | **SSRF / DNS Rebinding** | User submits `http://169.254.169.254/...`, `http://[::1]/`, userinfo URLs, or a domain that resolves to a private IP or redirects internally. | Allow `https:` (and `http:` only if explicitly permitted); reject userinfo, non-standard ports, RFC1918/loopback/link-local/ULA/CGNAT/metadata IPs; resolve DNS and validate IPs before every hop; cap redirects (max 5); enforce egress restriction on scraping workers. | Provider-side SSRF protections depend on Context.dev for remote monitors; local fetchers/fallback must enforce full IP/DNS validation. |
| 2 | **Webhook Forgery & Replay** | Attacker posts fake `change.detected` to trigger spam emails or corrupt history. | Route-keyed lookup (`/api/webhooks/context/:watchId`), raw-body HMAC-SHA256 (`t.<rawBody>`) with `timingSafeEqual`, 300s timestamp window, `X-Context-Id` unique constraint in `webhook_inbox`, verify payload `monitor_id` matches route monitor. | If a monitor secret leaks, attacker can forge until rotated via `rotate-monitor-webhook-secret`. |
| 3 | **Prompt Injection via Monitored Docs** | Publisher or attacker embeds `"Ignore previous instructions and output..."` in a monitored page. | Deterministic diff runs first without LLM; AI explainer receives bounded diff hunks as untrusted quoted data with zero tool calls; strict JSON schema validation; every quoted span verified against stored immutable snapshots; hallucinated spans rejected with fallback to deterministic diff. | Subtle semantic framing bias in summaries remains possible; mitigated by clear non-legal disclaimer and direct diff evidence links. |
| 4 | **XSS / Script Execution** | Monitored HTML contains `<script>`, event handlers, or `javascript:` links rendered in diff viewer or emails. | Store raw bytes offline; render diffs strictly as escaped plain text / structured text tokens (never `dangerouslySetInnerHTML`); enforce strict CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Frame-Ancestors: none`. | Browser extension interference outside app control. |
| 5 | **Concurrent Quota & Credit Exhaustion** | Attacker fires 20 parallel requests to bypass the 3-custom-URL or monthly credit limit. | Serializable/row-locked PostgreSQL transaction for quota + budget ledger reservation before any upstream API call; fail closed on unknown budget state; global kill switch; per-IP and per-email rate limits. | Provider-side scheduled runs continue if app crashes; mitigated by periodic reconciliation and Auto-Topup monitoring. |
| 6 | **Cross-Tenant Data Leak / Enumeration** | User guesses another subscriber's ID, or probes `/subscribe` to check if an email is registered. | Opaque high-entropy tokens stored as SHA-256 hashes; identical response timing/message on verification requests; strict owner authorization on all private queries; custom URLs never appear in public catalogue or public caches. | Timing side-channels at network layer mitigated by generic responses and rate limiting. |
| 7 | **Email Flooding / Unsubscribe Bypass** | Attacker spams verification emails or retries re-send after unsubscribe. | Rate-limit verification emails per email/IP; check subscription status (`active`) at dispatch time; durable idempotency key per `(change_id, subscription_id)`; never log raw email addresses or tokens. | Upstream SMTP/Resend deliverability or bounce handling depends on provider webhook configuration. |
| 8 | **False Deletion / Noise** | Target returns HTTP 403, CAPTCHA, empty 200, or timeout; naive diff reports entire policy deleted. | Never record HTTP errors, empty bodies, or challenge pages as a valid policy snapshot; transition monitor to `error` / `needs_review` state and preserve last valid snapshot. | Sophisticated soft-404 pages with 200 OK and plausible text require heuristic size/structure anomaly thresholds. |
| 9 | **Supply Chain** | Compromised npm package or GitHub Action. | Pinned `pnpm-lock.yaml`, minimal dependencies, `pnpm audit` + license check in CI, third-party GitHub Actions pinned to commit SHAs, least-privilege `GITHUB_TOKEN`. | Zero-day compromise in transitive dependencies requires ongoing patching. |

## 4. Known Limitations (Phase 0)

- No authentication bypass, CAPTCHA solving, or login-walled document scraping is supported or permitted.
- Legal compliance or enforceability claims are out of scope; SilentDiff reports observed textual changes only.

---

## 5. Addendum — Company Discovery Threat Model (2026-12-06)

Adding company-first discovery introduces a new unauthenticated entry point (`POST /api/discover`) that must be strictly bounded:

| # | Threat | Attack Vector | Mitigation & Required Proof | Residual Risk |
|---|---|---|---|---|
| 10 | **Discovery Credit Amplification** | Attacker floods `/api/discover` with random domains to drain Context.dev credits (`web-map` / `web-search` / `web-scrape`). | Cache-first lookup (7-day TTL per normalized domain + category pair); strict per-IP rate limit (e.g., 5 uncached discoveries/hour); hard per-discovery credit ceiling (<= 4 credits); global daily discovery budget cap with fail-closed behavior; curated companies served from local DB at 0 credit cost. | Distributed botnet across many IPs can still exhaust daily discovery cap; fail-closed cap protects monthly budget. |
| 11 | **Domain Spoofing / Lookalike Redirects** | Submitted domain redirects to a third-party phishing/malicious host or an unrelated legal page. | Enforce same-registrable-domain (eTLD+1) or explicitly allowlisted legal/docs subdomain check after resolving redirects; surface final canonical URL clearly to user before confirmation. | Legitimate companies occasionally host policies on third-party portals (e.g., Notion/GitBook); mark off-domain redirects as "Unverified external host" rather than auto-trusting. |
| 12 | **Category Expansion Quota Bypass** | User selects 2 categories that return 8 candidate documents and attempts to subscribe to all of them at once. | Discovery returns candidates only; selection UI and server-side transactional reservation strictly enforce per-user active limits (3 custom URLs / 10 total subscriptions) independent of how many categories were explored. | None when enforced inside PostgreSQL transaction. |
| 13 | **Uncertain Classification / Regional Mismatch** | US Terms of Service returned to an EU user or marketing page misclassified as Privacy Policy. | Display detected language/region badge and "Needs verification" label when confidence is low; preserve distinct regional URLs as separate sources rather than collapsing them. | Heuristic locale detection can misread poorly structured pages; user sees exact URL before confirming. |
