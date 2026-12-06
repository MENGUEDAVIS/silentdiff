# ADR-0003: Multilingual SEO, Indexing Boundaries & `llms.txt`

**Date:** 2026-12-06  
**Status:** Accepted for Phase 2 Implementation

## Decision

1. **Path-based SSR/SSG localization (never query-param-only):**
   - English public pages: `/en`, `/en/companies`, `/en/companies/[slug]`, `/en/docs`, `/en/how-it-works`.
   - French public pages: `/fr`, `/fr/companies`, `/fr/companies/[slug]`, `/fr/docs`, `/fr/how-it-works`.
   - Root `/` redirects cleanly to `/en` (or `/fr` based on `Accept-Language` preference) while keeping `x-default` pointed at `/en`.

2. **Metadata & Structured Data on every public page:**
   - Unique `<title>` and `<meta name="description">` per route and locale (no em-dashes).
   - Canonical URL + reciprocal `hreflang` (`en`, `fr`, `x-default`).
   - Open Graph (`og:title`, `og:description`, `og:url`, `og:locale`, `og:type`) and X Card (`twitter:card`, `twitter:title`, `twitter:description`).
   - JSON-LD (`SoftwareApplication` / `WebSite` on landing, `BreadcrumbList` on inner pages).

3. **Strict Public vs Private Indexing Boundary:**
   - `robots.ts` explicitly allows public localized routes and disallows `/en/app`, `/fr/app`, `/app`, `/api/`, `/en/login`, `/fr/login`.
   - Authenticated routes send `X-Robots-Tag: noindex, nofollow` and `<meta name="robots" content="noindex, nofollow">`.
   - `sitemap.ts` includes ONLY verified public routes and explicitly approved public catalogue companies. Custom user-submitted URLs and personal subscriptions never appear in sitemaps, public routes, or public caches.

4. **AI Agent Discoverability (`public/llms.txt`):**
   - Accurate, concise `llms.txt` indexing public documentation, open-source self-hosting guide, and public catalogue boundaries without fabricated metrics or unverified claims.
