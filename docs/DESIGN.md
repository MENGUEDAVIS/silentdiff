# SilentDiff — Design System & Visual Direction

**Status:** Phase 1 Proposal (2026-12-06)  
**Target accessibility:** WCAG 2.2 AA, responsive from 320px to 1440px+  
**Languages:** English (`en`) and French (`fr`) from day one

## 1. Visual Principles

1. **White-dominant editorial precision (light mode):** Crisp white (`#FFFFFF`) and subtle paper off-white (`#F8FAFC`) surfaces structured by 1px hairline borders (`#E2E8F0`) rather than heavy drop shadows or stacked gradient cards.
2. **Restrained blue accent:** Royal blue (`#2563EB`) in light mode and legible sky-blue (`#60A5FA`) in dark mode, reserved exclusively for primary actions, active navigation, focus rings, and technical links.
3. **Intentional dark mode (not inverted light mode):** Deep slate-navy canvas (`#0B1120`) with elevated panel surface (`#111827`), muted slate borders (`#1F2937`), and soft off-white text (`#F1F5F9`).
4. **Ledger and diff-first hierarchy:** Public document lists use clean horizontal-rule ledger rows (inspired by `nextbigthing.ag` and `aurasite.com.au`) rather than repetitive 3-column card grids.
5. **Evidence over decoration:** No glowing orbs, no mesh gradients, no invented social proof, no fake user counts, no unverified legal verdicts. Demo fixtures are explicitly labeled.

## 2. Semantic Color Tokens

### Light Mode (`[data-theme="light"]`)
| Token | Value | Usage | Contrast vs Canvas |
|---|---|---|---|
| `--bg-canvas` | `#FFFFFF` | Primary page canvas | — |
| `--bg-subtle` | `#F8FAFC` | Secondary panels, table headers, diff context | — |
| `--bg-muted` | `#F1F5F9` | Subtle hover rows, code chips | — |
| `--text-primary` | `#0F172A` | Primary headings and body copy | 17.8:1 |
| `--text-secondary` | `#475569` | Metadata, timestamps, subtitles | 7.6:1 |
| `--text-muted` | `#64748B` | Captions, line numbers | 4.8:1 |
| `--border-default` | `#E2E8F0` | 1px structural hairline borders | — |
| `--border-strong` | `#CBD5E1` | Input borders, interactive dividers | — |
| `--accent` | `#2563EB` | Primary CTA, active links, focus rings | 5.2:1 (white text) |
| `--accent-hover` | `#1D4ED8` | Primary CTA hover | 6.7:1 |
| `--accent-soft` | `#EFF6FF` | Active pill tint, selected row tint | — |
| `--diff-add-bg` | `#ECFDF5` | Inserted text background | — |
| `--diff-add-text` | `#065F46` | Inserted text & `+` marker | 7.4:1 |
| `--diff-del-bg` | `#FEF2F2` | Deleted text background | — |
| `--diff-del-text` | `#991B1B` | Deleted text & `-` marker | 7.7:1 |
| `--status-warn-bg` | `#FFFBEB` | Expiring / review needed tint | — |
| `--status-warn-text` | `#92400E` | Expiring / warning label | 7.1:1 |

### Dark Mode (`[data-theme="dark"]`)
| Token | Value | Usage | Contrast vs Canvas |
|---|---|---|---|
| `--bg-canvas` | `#0B1120` | Deep navy-slate page canvas | — |
| `--bg-subtle` | `#111827` | Elevated panels, table headers, diff container | — |
| `--bg-muted` | `#1E293B` | Hover rows, badges, secondary buttons | — |
| `--text-primary` | `#F1F5F9` | Primary headings and body copy | 16.5:1 |
| `--text-secondary` | `#94A3B8` | Metadata, subtitles | 6.8:1 |
| `--text-muted` | `#94A3B8` | Line numbers, captions (kept >= 4.5:1) | 6.8:1 |
| `--border-default` | `#1E293B` | 1px structural hairline borders | — |
| `--border-strong` | `#334155` | Inputs, focusable borders | — |
| `--accent` | `#3B82F6` | Primary button fill | 4.6:1 (white text) |
| `--accent-text` | `#60A5FA` | Links, active text on dark canvas | 7.4:1 |
| `--accent-soft` | `#172554` | Active pill tint | — |
| `--diff-add-bg` | `#052E16` | Inserted text background | — |
| `--diff-add-text` | `#86EFAC` | Inserted text & `+` marker | 11.2:1 |
| `--diff-del-bg` | `#450A0A` | Deleted text background | — |
| `--diff-del-text` | `#FCA5A5` | Deleted text & `-` marker | 9.3:1 |
| `--status-warn-bg` | `#451A03` | Expiring / warning tint | — |
| `--status-warn-text` | `#FCD34D` | Expiring / warning label | 10.4:1 |

## 3. Typography

- **Primary Sans:** `Inter`, falling back to `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`. (Self-hosted via `next/font` in production; system fallback renders cleanly offline.)
- **Monospace:** `JetBrains Mono`, falling back to `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` for URLs, SHA-256 digests, UTC timestamps, line numbers, and diff markers.
- **Scale & Hierarchy:**
  - H1 (Hero): `clamp(2rem, 4vw, 3rem)`, weight `600`, tracking `-0.03em`, line-height `1.12`.
  - H2 (Section): `1.375rem`, weight `600`, tracking `-0.02em`, line-height `1.25`.
  - Body: `0.9375rem`–`1rem` (15–16px), line-height `1.6`.
  - Technical metadata / table cells: `0.8125rem` (13px), `font-variant-numeric: tabular-nums`.

## 4. Layout, Spacing & Component Rules

- **Max width:** `1160px` centered container with `24px` desktop / `16px` mobile horizontal gutters.
- **Radii:** Modest and consistent (`6px` inputs/buttons, `8px` panels/diff frames, `9999px` only for compact status pills).
- **Accessible Diffs:** Every inserted/deleted line or span pairs color with an explicit symbol (`+` / `-`), screen-reader label (`Added:` / `Removed:`), and left accent bar (`3px solid`). Users can toggle **Unified** vs **Side-by-side** and **Show/Hide unchanged context**.
- **Motion:** Subtle `150ms ease` transitions for hover/focus/tab switches only. `@media (prefers-reduced-motion: reduce)` sets all animation and transition durations to `0.01ms`.
- **i18n (EN/FR):** All UI strings come from typed message catalogs. Navigation, buttons, and badges accommodate 20–30% longer French labels without wrapping awkwardly or overflowing at `320px`.
