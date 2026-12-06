# Design Reference Inventory

**Capture date:** 2026-12-06  
**Tool used:** Inspo MCP (`https://inspo.context.dev/mcp` -> `search_designs`) + direct inspection of `https://www.context.dev/` and `https://ndjanajerry.com/`.  
**IP & Licensing policy:** All references are used strictly for layout, typographic, and visual-hierarchy analysis. No proprietary HTML, CSS, JS, logos, or illustrations are copied. SilentDiff's prototypes and UI are written from scratch.

## Selected References

### 1. Landing Page & Developer Tool Credibility
- **`https://docsalot.dev`** (Inspo Query 1, craft 5/5)
  - *Observed traits:* Off-white canvas (`#f9f8f5`), deep slate text (`#1b202c`), royal blue accent (`#2563eb`), tight negative tracking on grotesque sans-serif headlines, interactive product preview framed cleanly in the hero.
  - *Adopted principle:* Restrained white/off-white + royal blue palette; real interactive product preview (live diff excerpt) instead of generic marketing graphics.
- **`https://toolzin.com`** (Inspo Query 1, craft 5/5)
  - *Observed traits:* Zero drop shadows, 1px crisp borders for all containers, monospace index prefixes (`01`, `02`, `03`), utilitarian library feel.
  - *Adopted principle:* 1px hairline border system and monospace technical indexing.
- **`https://www.context.dev/`** (Owner reference)
  - *Observed traits:* Restrained developer-tool positioning, direct product clarity, clean structured navigation.
- **`https://ndjanajerry.com/`** (Owner reference)
  - *Observed traits:* Clean white and blue visual language, calm engineering credibility, readable spacing.

### 2. Public Transparency Archive & Document Catalogue
- **`https://nextbigthing.ag`** (Inspo Query 2, craft 5/5)
  - *Observed traits:* Full-width horizontal hairline rules structuring a ledger-like table, clean top filter bar, high-contrast clinical typography.
  - *Adopted principle:* Ledger-style rows for the public document catalogue and recent changes feed instead of noisy card grids.
- **`https://aurasite.com.au`** (Inspo Query 1, craft 5/5)
  - *Observed traits:* Tabular log-style updates with stamped technical metadata (timestamps, hashes, sources).
  - *Adopted principle:* Explicit UTC timestamp + SHA-256 prefix metadata on every snapshot and change row.

### 3. Monitoring Dashboard & Dark Mode
- **`https://checklyhq.com`** (Inspo Query 3, craft 5/5)
  - *Observed traits:* Deep navy dark mode (`#041734`-family), crisp white headings, muted blue-grey secondary text, electric blue interactive accent, monospaced technical outputs.
  - *Adopted principle:* Slate-navy dark mode palette (`#0B1120` canvas, `#111827` surface, `#60A5FA` links).
- **`https://keywordsai.co`** (Inspo Query 3, craft 5/5)
  - *Observed traits:* Clean Inter typography, dark-mode data table previews with hairline borders and electric blue accents.
  - *Adopted principle:* Clean tabular subscription status and quota display.

## Rejected Patterns (Deliberately Excluded)

- **`cooltools.tech` ambient violet glow & glowing borders:** Too decorative/futuristic; conflicts with compliance-oriented transparency credibility.
- **`subwatch.co` pure `#000000` OLED pitch black:** Excessive contrast harshness for long-form legal text diff reading; chose `#0B1120` deep slate-navy instead.
- **`byheart.com` repetitive vertical timeline cards:** Monotonous for dense multi-company document logs; chose compact hairline ledger rows instead.
- **`nextbigthing.ag` ultra-light 92px hero headings:** Wastes above-the-fold space before reaching the URL input and catalogue; chose compact, purposeful 36–48px headings.
