# Design Reference Inventory (Updated v2)

**Capture date:** 2026-12-06  
**Methods:** Live browser rendering & computed-style/CSS inspection (`agent-browser` + `curl`) of `https://www.context.dev/`, `https://www.context.dev/monitors-api`, `https://www.context.dev/free-tools`, and `https://inspo.context.dev/`, plus Inspo MCP (`search_designs`).  
**IP & Licensing policy:** All references were analyzed strictly for layout, typographic, spacing, and interaction patterns. SilentDiff's HTML, CSS, JS, and SVG assets are written from scratch.

## Primary Live References Inspected

1. **`https://www.context.dev/`** (screenshot: `docs/design/context-ref/context-home.png`)
   - *Verified CSS/DOM findings:* Uses `Rethink Sans` (`--font-rethink-sans`) + `Doto` (`--font-doto`), pure `#FFFFFF` canvas, `--border: 0 0% 90.2%`, full-pill primary CTAs (`#09090B` + blue-outlined secondary pill), peripheral blue dot-matrix accents, and a signature blue dot-textured rounded frame (`~28px`) surrounding an elevated white interactive input widget.
   - *Adopted for SilentDiff:* Warm geometric `Rethink Sans` typography, airy white canvas, pill button hierarchy, peripheral radar-dot geometry, and floating blue Discovery Stage (`Direction A`).
2. **`https://www.context.dev/monitors-api`** (screenshot: `docs/design/context-ref/context-monitors.png`)
   - *Observed traits:* Two-tone display headline (black first line + vibrant blue second line), clear plain-language subheadline, approachable visual demonstration of scheduled monitoring.
   - *Adopted for SilentDiff:* Two-tone hero headline (*"Stay informed when **the web changes.**"*) and human-readable monitoring narrative.
3. **`https://www.context.dev/free-tools`** (screenshot: `docs/design/context-ref/context-free-tools.png`)
   - *Observed traits:* Zero-friction framing ("Free Tools, zero friction"), honest allowance disclosure right under the headline.
   - *Adopted for SilentDiff:* Transparent 30-day manual-renewal & demo notices without cluttering the hero.
4. **`https://inspo.context.dev/`** (screenshot: `docs/design/context-ref/inspo-home.png`)
   - *Verified CSS findings:* Deep obsidian-charcoal dark canvas (`#0D1016`/`#111214`), soft elevated dark cards, restrained blue scale (`#172340` to `#3B73ED`), calm centered command-bar layout.
   - *Adopted for SilentDiff:* Intentional dark mode palette across all v2 pages and the calm search-first composition in `Direction C`.
5. **Owner UX Reference (`SilentDiff_Discovery_Prototype.html`) & Brand Mark (`SilentDiff Blue Radar Logo.png`)**
   - *Adopted for SilentDiff:* 4-step company-first discovery interaction (domain -> up to 2 of 6 categories -> verified candidate checkboxes max 3 -> email verification + secondary direct URL toggle) and the Blue Radar SVG mark.

## Rejected Patterns
- Overly technical engineering-ledger landing page (v1 prototype): exposed SHA-256 hashes, raw `+3/-2` line counts, and UTC strings directly in the primary consumer flow.
- Cramped multi-row wrapping mobile header (v1 prototype): replaced with a single-row bar + accessible slide-down mobile drawer.
- Generic AI SaaS neon mesh gradients and glowing cards (`cooltools.tech`): explicitly excluded.
