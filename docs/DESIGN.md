# SilentDiff — Revised Design System (v2)

> **Context.dev supports this work** through its ambassador program. SilentDiff uses Context.dev to read pages that change over time. New Context.dev accounts get **25% off for 6 months** with the code `DAVIS25OFF` or [this link](https://link.context.dev/davis-jerry).


**Status:** Phase 1 Revision — Ready for owner review (2026-12-06)  
**Guiding Principle:** *Make the complexity invisible, not absent.*  
**Target accessibility:** WCAG 2.2 AA · Responsive 320px–1440px+ · English & French

## 1. Product Experience Shift (Company-First)

Following the Phase 1 review, SilentDiff moves from a raw URL/engineering utility to an approachable, company-first transparency product:
1. **Company-first discovery:** Users enter a company domain (e.g., `stripe.com`) and choose up to two interest categories (`Terms of Service`, `Privacy & Data`, `Pricing & Plans`, `API & Documentation`, `Licenses & Policies`, `Other public changes`). Direct document URL submission remains available as a secondary option.
2. **Progressive disclosure:** Bounded discovery progress -> verified official document candidates (with region/language & shared-monitor badges) -> user confirmation (max 3) -> email verification.
3. **Human-first change viewer:** Default view answers *What changed*, *Why it might matter*, *What is unknown*, and *Where to verify*. GitHub-style exact diff (Unified + Side-by-side) is a secondary tab; SHA-256 digests, snapshot IDs, and extractor versions live in a collapsible Technical Evidence drawer.
4. **Approachable dashboard:** Card-first layout (mobile and desktop) using plain-language status and actionable failure guidance instead of raw HTTP status codes.

## 2. Visual Identity & Brand System

- **Logo:** SilentDiff Blue Radar mark (`design/assets/logo.png` + crisp inline SVG for theme-aware headers) — concentric broken blue arcs with a 45° sweep needle and signal dot.
- **Typography:** `Rethink Sans` (OFL, inspired by Context.dev's approachable geometric warmth) paired with `JetBrains Mono` strictly for URLs, line numbers, and the collapsible technical evidence drawer.
- **Light Mode (dominant white):**
  - Canvas `#FFFFFF`, soft surface `#F8FAFC`, elevated cards `#FFFFFF` with subtle shadow (`0 10px 28px rgba(11,17,26,0.07)`).
  - Deep ink `#0B111A`, secondary `#475569`, hairline border `#DCE3ED`.
  - Signature Radar Blue `#1D5BFF` (hover `#1546CC`, soft tint `#EFF5FF`, border `#BFD6FF`).
  - Pill buttons (`9999px`) in deep ink (`#0B111A`) and radar blue (`#1D5BFF`).
- **Dark Mode (intentional obsidian-slate, inspired by Inspo):**
  - Canvas `#0D1016`, surface `#141923`, elevated card `#171D28`, border `#283246`.
  - Primary text `#F3F6FB`, secondary `#A1AEBF`, radar blue `#3B7BFF` / link `#73A4FF`.
- **Signature Visual Motif:** Peripheral subtle blue dot-matrix pattern framing the hero and the rounded `28px` blue discovery stage (`Direction A: Radar Stage`) — harmonizing with the Blue Radar Logo without generic SaaS gradients or glowing orbs.

## 3. Navigation, Mobile & Accessibility

- **Mobile Navigation (`<= 860px`):** Single-row sticky header with SilentDiff Blue Radar Logo + dedicated menu button (`aria-expanded`, `aria-controls`) opening a clean slide-down drawer containing nav links, EN/FR toggle, and Light/Dark toggle. Verified `0px` horizontal overflow at `390px` in French.
- **Diff Accessibility:** Color-blind-safe `+`/`-` markers, left accent bars (`3px`), `Removed`/`Added` explicit labels, and `aria-label` on changed lines.
- **Motion:** Subtle `140–150ms` transitions; `@media (prefers-reduced-motion: reduce)` disables all transitions and spinner motion.

## 4. Three Homepage Directions for Review

| Direction | File | Composition & Interaction |
|---|---|---|
| **A — Radar Stage** *(Recommended)* | `design/v2/direction-a-radar-stage.html` | Centered Context.dev-inspired hero, two-tone headline, peripheral radar dots, floating blue-framed interactive 4-step Discovery Studio, immediate Before/After demo, popular companies, open-source commitments. |
| **B — Split Signal** | `design/v2/direction-b-split-signal.html` | Asymmetric 2-column hero: editorial headline + trust bullets + quick companies left; elevated Discovery card with `1. Company -> 2. Documents -> 3. Email` stepper right. |
| **C — Editorial Index** | `design/v2/direction-c-editorial-index.html` | Inspo-inspired minimal centered pill search bar + floating category grid, putting a live plain-language Change Story directly below the hero. |
