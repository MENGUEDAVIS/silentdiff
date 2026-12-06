# Security Policy

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Report security issues privately to the maintainer (Jerry Davis NDJANA MENGUE) with:
- A clear description of the vulnerability and affected route/module.
- Minimal reproduction steps or proof-of-concept.
- Potential impact assessment.

## Implemented Protections (Verified by Automated Tests)

- **OWASP A01 (Broken Access Control):** Server-side HMAC session validation and strict `ownerUserId` checks on all `/app/*` and `/api/app/*` endpoints.
- **OWASP A10 (SSRF):** Strict HTTPS validation rejecting userinfo, unsafe ports, localhost, RFC1918/loopback/link-local/CGNAT/metadata IPs, and hex-normalized IPv4-mapped IPv6 (`::ffff:7f00:1`).
- **Webhook Integrity:** Constant-time HMAC-SHA256 verification over raw request bytes before JSON parsing, 300-second replay window, and unique `X-Context-Id` inbox deduplication.
- **LLM01 (Prompt Injection):** Deterministic diffing runs independently; AI explanations cannot execute tools and every cited span is verified against immutable snapshots before acceptance.
- **XSS Prevention:** Diffs and email bodies escape all untrusted source text; no raw external HTML is injected into the DOM.
