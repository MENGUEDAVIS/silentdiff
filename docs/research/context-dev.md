# Context.dev API & Capability Audit

> **Context.dev supports this work** through its ambassador program. SilentDiff uses Context.dev to read pages that change over time. New Context.dev accounts get **25% off for 6 months** with the code `DAVIS25OFF` or [this link](https://link.context.dev/davis-jerry).


**Audit date:** 2026-12-06  
**Sources inspected:**
- Official docs: `https://docs.context.dev/llms.txt`, `https://docs.context.dev/monitors/overview.md`, `https://docs.context.dev/monitors/webhooks.md`, `https://docs.context.dev/webhooks.md`, `https://docs.context.dev/account/credits.md`, `https://docs.context.dev/sdks/typescript.md`
- Terms of Service: `https://www.context.dev/term` (last updated October 26, 2026)
- Prompt library: `https://www.context.dev/prompts` (520 prompts across 13 categories including Coding and Web Scraping)
- Installed MCP schemas (`~/.gemini/antigravity-cli/mcp/context/*.json`) and read-only metadata tools (`get-monitor-limits`, `get-usage`, zero billable credits)

## 1. Runtime SDK vs MCP

- **Development/research**: Context.dev MCP server is available locally with 50+ tools (`create-monitor`, `update-monitor`, `delete-monitor`, `get-monitor`, `list-monitors`, `get-monitor-limits`, `run-monitor-now`, `list-monitor-changes`, `get-change`, `list-webhook-deliveries`, `rotate-monitor-webhook-secret`, `web-scrape`, `web-map`, `web-search`, `parse-document`, `web-styleguide`, `get-usage`, etc.).
- **Production runtime**: SilentDiff must use the official server-side TypeScript SDK (`npm install context.dev`, requires Node.js 20+, reads `CONTEXT_DEV_API_KEY`), isolated behind `src/adapters/context-dev/`. Never rely on a developer MCP session at runtime.

## 2. Monitors API Capabilities

Supported target types (`create-monitor` / `update-monitor`):
- `page`: Watches a single public HTTP(S) URL. Supports `include_selectors`, `exclude_selectors`, `normalize_whitespace` (default `true`), optional `actions` (paid plan only, resets baseline on change), and `exact` or `semantic` detection.
- `sitemap`: Watches a sitemap URL for added/removed URLs (`exact` only).
- `extract`: Extracts structured JSON across up to 50 pages (`semantic` only, 10 credits/run — too expensive for SilentDiff MVP).
- `search`: Runs a web search on each check (`exact` or `semantic`, 2 credits/run).

**SilentDiff choice for MVP:** Use `target.type = "page"` with `change_detection.type = "exact"` and `normalize_whitespace = true` (plus optional `include_selectors` / `exclude_selectors` per curated document). This gives deterministic visible-text diffing at the lowest credit cost (1 credit/run) and keeps AI explanation strictly under SilentDiff's evidence-grounded contract.

**Schedule:** Interval-based (`minutes`, `hours`, `days`), minimum 10 minutes, maximum 365 days. Default is 1 day (matches SilentDiff's proposed daily cadence).

**Lifecycle:** `active` or `paused` via `update-monitor`; `delete-monitor` removes the monitor permanently. Changing target selectors or detection rules resets the baseline.

## 3. Verified Credit Pricing & Limits

From `https://docs.context.dev/account/credits.md` (verified 2026-12-06):

| Operation | Credits | Notes |
|---|---:|---|
| Monitor run (`page` or `sitemap`, no browser actions) | 1 | Baseline run counts; failed and skipped runs are free (0). |
| Monitor run (`page` with browser actions, or `search`) | 2 | Requires paid plan for actions. |
| Monitor run (`extract`) | 10 | Not used in SilentDiff MVP. |
| Scrape (base) | 1 | +1 with highlights, +4 with JSON extraction, +1/page PDF OCR. |
| Map URLs | 1 | 2 with `search` filter. |
| Search | 1 / 10 results | +1/10 with highlights; +1/result with Markdown. |
| Parse document | 1 | +1 per OCR-recovered page. |
| Styleguide / Brand | 10 | Avoid unnecessary repeated calls. |
| Management, logs, webhook deliveries, limits, usage | 0 | Free operational calls. |

**Key operational findings:**
1. **Active monitor limit (verified via `get-monitor-limits`):** On the current `starter` monitor tier, `monitors_limit` is **100 active monitors** across the account. A 50-document curated catalogue would consume 50% of the total monitor slots, leaving at most 50 slots for custom user URLs (minus any pre-existing monitors on the account).
2. **Auto-Topup risk (verified via ToS Section 9 & `get-usage`):** Paid plans enable Auto-Topup by default and invoice overages when credits run low. SilentDiff must enforce a hard local budget ceiling, atomic credit reservations, and an automated kill switch/pause before approaching any cap.
3. **Response headers & JSON metadata:** Every billed API response includes `X-Credits-Used` and JSON `key_metadata.credits_consumed` / `credits_remaining`, allowing exact ledger reconciliation.

## 4. Verified Webhook Contract

From `https://docs.context.dev/webhooks.md` and `https://docs.context.dev/monitors/webhooks.md`:

- **Events**:
  - `change.detected` (default): sent when a run detects a change; payload contains `data.change`.
  - `run.completed`: sent after every completed run (including baseline and no-change runs); payload contains `data.run` and `data.change` (`null` if no change).
  - **Gap**: Failed and skipped runs emit **no webhook**. SilentDiff must subscribe to both `change.detected` and `run.completed` and run a periodic reconciliation job polling `list-monitor-runs` to detect stalled or failed monitors.
- **Envelope & Headers**:
  - Body fields: `event`, `id`, `created_at`, `data`.
  - Headers: `X-Context-Event` (must match `body.event`), `X-Context-Id` (must match `body.id`; stable deduplication key across retries/replays), `X-Context-Signature`, `X-Context-Delivery-Id`, `X-Context-Attempt`.
- **Signature verification**:
  - Header format: `X-Context-Signature: t=<unix_seconds>,v1=<64_hex_chars>`.
  - Signed payload: `${t}.${rawRequestBody}` using HMAC-SHA256 with the monitor's full `webhook.secret` string (including `whsec_` prefix, not base64-decoded).
  - Constant-time comparison (`crypto.timingSafeEqual`) before JSON parsing.
  - Replay window: reject if `|now_seconds - t| > 300` (5 minutes).
- **Per-monitor secrets & routing**:
  - Each monitor has its own `webhook.secret` returned on creation, URL update, or `rotate-monitor-webhook-secret`.
  - Route pattern: `POST /webhooks/context/:watchToken` where `:watchToken` is an application-generated lookup ID (not authentication). Look up the encrypted monitor secret by `:watchToken`, verify HMAC, then confirm the payload's `monitor_id` matches the stored monitor.
- **Retries & replay**:
  - Receiver must persist to durable inbox and return `2xx` within 15 seconds.
  - Pass `retry: {}` to enable default backoff (10s, 1m, 5m, 30m, 2h, 6h, 16h, up to 10% jitter).
  - Manual replay via `retry-webhook-delivery` is available for 7 days; delivery history is retained for 30 days.

## 5. Terms of Service & Unconfirmed Items

Checked `https://www.context.dev/term` (updated 2026-10-26):
- **Section 4.4**: Free plans, demos, trials, and promotional/grant credits are provided as-is, may have lower limits, and may be changed or discontinued.
- **Section 6**: Prohibits reselling, sublicensing, or giving third parties direct access to Context.dev as a standalone pass-through API or white-label scraping service without written agreement. Building a distinct end-user product (SilentDiff) is distinct from a pass-through API, **but**:

### Unconfirmed items requiring owner/provider confirmation before hosted launch

1. **Promotional/Ambassador credit terms**: Confirm in writing with Context.dev that Ambassador credits may power a free, rate-limited public hosted beta of SilentDiff.
2. **Active monitor cap**: Decide whether to launch the hosted beta with a smaller curated catalogue (e.g., 20–25 documents instead of 50) or upgrade the monitor tier above 100 monitors.
3. **Full snapshot text in `change.detected` / `get-change`**: Confirm via a single budgeted live smoke test (Phase 8, after approval) whether `get-change` returns both complete old and new full-page text or only diff hunks. Until verified, SilentDiff's pipeline is designed to store its own immutable baseline snapshot via `web-scrape` on monitor creation and fetch/preserve full text on confirmed changes so deterministic diffing never depends on provider retention.
4. **Live credit budget approval**: Zero billable Context.dev credits have been spent in Phase 0/1. Any live API experiment requires an explicit micro-budget approval (proposed Phase 8 smoke test ceiling: <= 25 credits).
