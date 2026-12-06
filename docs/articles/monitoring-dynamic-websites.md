# Monitoring Dynamically Rendered Websites: What Historical Archives Miss and How Capture Quality Guards Prevent False Diffs

Modern SaaS pricing pages, legal terms, and API documentation are rarely plain static HTML files. They frequently rely on React Server Components (RSC) streaming payloads, client-side JavaScript hydration, interactive billing toggles, and runtime API calls.

When building SilentDiff, an open-source web document monitoring platform, we ran into a concrete question during historical verification: **why did a 2025 Wayback Machine snapshot of a SaaS pricing page appear to be missing paid plan prices?**

Instead of guessing the cause, we ran a controlled 6-stage experiment on `https://linear.app/pricing` comparing historical archives, raw HTTP fetches, headless browser renders, and Context.dev Scrape output.

---

## 1. Controlled Experiment Design

Target URL: `https://linear.app/pricing`  
Historical snapshot queried via Wayback Machine CDX API: `2025-01-07T09:47:23Z` (`https://web.archive.org/web/20250107094723/https://linear.app/pricing`)  
Live capture date: `2026-12-06`

We evaluated six distinct capture stages:

1. **Original archived HTML** (`id_` raw Wayback response without Wayback banner injection, HTML tags and `<script>` blocks stripped).
2. **Archived browser rendering** (Wayback snapshot opened in a real Chromium headless browser with JavaScript execution enabled).
3. **Current raw HTML** (direct HTTP `GET` without JavaScript execution).
4. **Current Context.dev Scrape output** (`web-scrape` Markdown format).
5. **Current rendered browser content** (live URL opened in headless Chromium).
6. **Context.dev browser actions** (evaluated only if standard scrape failed to capture the target content).

---

## 2. Empirical Results

| Stage | Provenance | HTTP | Measured Size / Visible Text | Pricing Tiers Observed | Dollar Figures Observed | Capture Quality Classification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Wayback raw HTML (`20250107094723id_`) | `200` | `714,684` raw bytes / `557` visible chars | Free, Basic | `$0` only | `historical_evidence_insufficient` |
| 2 | Wayback rendered browser (`20250107094723`) | `200` | `3,684` visible chars | Free, Basic, Business, Enterprise | `$0` only | `historical_evidence_insufficient` |
| 3 | Current raw HTML (`fetch`, no JS) | `200` | `831,939` raw bytes / `5,667` visible chars | Free, Basic, Business, Enterprise | `$0`, `$10`, `$16` | `complete_capture` (default annual view) |
| 4 | Current Context.dev Scrape (`markdown`) | `200` | Structured Markdown + full feature matrix | Free, Basic, Business, Enterprise | `$0`, `$10`, `$16` | `complete_capture` |
| 5 | Current rendered browser (Chromium) | `200` | `4,811` visible chars | Free, Basic, Business, Enterprise | `$0`, `$10`, `$16` | `complete_capture` |
| 6 | Context.dev browser actions | N/A | Not executed (unnecessary for default annual pricing view) | N/A | N/A | Conditional (paid plan feature; only needed for interactive monthly/annual toggles) |

---

## 3. Root-Cause Findings

Comparing Stage 1 and Stage 2 on the exact same archived snapshot isolated two distinct causes rather than a single one:

1. **Streaming RSC payload inside `<script>` tags (Stage 1)**: The 2025 archived HTML weighed `714,684` bytes, yet stripping `<script>` and `<style>` tags left only `557` visible characters (mostly navigation links and `$0`). The body content lived inside serialized script chunks rather than static HTML nodes.
2. **Unresolved dynamic price hydration inside the archive sandbox (Stage 2)**: Rendering the exact same 2025 archive in a real browser executed the archived JavaScript and expanded the visible DOM from `557` characters to `3,684` characters, revealing all four plan names (`Free`, `Basic`, `Business`, `Enterprise`). Even so, paid dollar amounts remained absent (`["$0"]` only), showing that client-side price hydration or supporting runtime assets did not resolve completely inside the Wayback replay environment.
3. **Current server-rendered + hydrated output (Stages 3, 4, 5)**: By contrast, the live 2026 page rendered all four tiers (`Free $0`, `Basic $10/user/month`, `Business $16/user/month`, `Enterprise Custom`) across raw HTML, Context.dev Scrape Markdown, and live browser DOM. Context.dev Scrape produced clean Markdown ready for deterministic line-by-line diffing without requiring custom DOM selectors or browser actions.

---

## 4. The Four Complementary Layers of Reliable Monitoring

No single tool solves every web monitoring problem. SilentDiff separates responsibilities into four clear layers:

1. **Historical web archives (Wayback Machine CDX)**: Useful for exploratory historical context when a user first inspects a domain, but never treated as equivalent to a live rendered capture unless archive capture quality is verified complete.
2. **Modern web extraction APIs (Context.dev)**: Used for discovering official documents, retrieving rendered web content in clean Markdown, and verifying limits and brand assets. Context.dev browser actions remain an optional, conditional layer reserved for interactive UI states (such as toggling monthly vs. annual pricing) when genuinely needed.
3. **Scheduled shared monitoring**: When 100 users follow the same official URL, SilentDiff monitors one canonical source on a schedule and distributes verified updates to all subscribers.
4. **Deterministic comparison and capture-quality guards**: Before computing a diff or advancing a baseline, SilentDiff classifies every capture into one of seven explicit states (`complete_capture`, `partial_capture`, `dynamic_content_unavailable`, `source_unavailable`, `access_restricted`, `content_extraction_failed`, `historical_evidence_insufficient`).

---

## 5. Non-Negotiable Baseline Integrity Rules

Implemented in `src/domain/capture-quality.ts` and verified by `tests/capture-quality.test.ts`:

- **Never overwrite a reliable baseline with an incomplete capture**: If a live fetch hits a `403`, a `503`, or a JavaScript-only shell, `evaluateBaselineTransition` preserves the last known `complete_capture` baseline and marks the run `insufficient_evidence`.
- **Never compare captures of differing quality as equivalent**: Comparing a `historical_evidence_insufficient` Wayback capture against a `complete_capture` live page returns `incomparable_capture_quality` instead of fabricating a price increase or claiming a confirmed deletion.
- **Preserve full provenance**: Every `DocumentCaptureRecord` stores exact UTC timestamp, source URL, provenance mode, extraction configuration (`javascriptRendered`, `browserActionsUsed`, `httpStatus`), SHA-256 content hash, and diagnostic notes.

---

*Disclosure: Context.dev provides SilentDiff's API credits through its ambassador program. SilentDiff is an independent Apache-2.0 open-source project.*
