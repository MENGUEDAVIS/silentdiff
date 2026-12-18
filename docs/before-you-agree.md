# Before You Agree

Before You Agree lets visitors ask a question about a public page before they sign up, pay or share information. Monitoring requires separate confirmation.

The public example is **Atelier Lumen**, a fictional publisher. Its clauses are fixtures. They are not the terms of a real company.

## What a visitor can do

1. Open `http://localhost:3000/fr/before-you-agree` or `/en/before-you-agree`.
2. Search a name, a domain or an official link. The search stays on this server. An unknown link is not fetched.
3. Open Atelier Lumen, choose **Lumen Plus**, and read the price, renewal and refund passages.
4. Use **Check the clause** to see the exact sentence, the document, the collection date and the official link.
5. Switch language. The facts stay the same. The passage shown is the official copy for that language.
6. Tick **Pricing** and confirm a watch only after signing in. Opening the sheet does not subscribe anyone.
7. In demo mode the watch is stored in memory until restart. No publisher is contacted and no email is sent.

For a live check, search for WhatsApp, select its privacy policy and choose “How is my data used?”. Confirm to fetch the page. A direct link authorizes that page and up to two legal documents from the same site. Catalogue selections never expand. The four-reading limit applies separately to the browser and network address. The temporary result is available in the original browser and session on the same server process.

## Questions from the workspace

The account tab at `/{locale}/app?tab=before-you-agree` opens the same catalogue as the public search. Enter a question of 5 to 280 characters or pick a suggested topic. Free text travels in the POST body and stays in the temporary receipt. Only its category is counted in PostgreSQL. A configured model receives the question and relevant excerpts. For questions about training on private chats, a passage must discuss both training and messages. If the reader finds no such passage, the answer stays open.

Migration `0021_reading_metrics.sql` adds visits, reading outcomes and platform token counts. A visible tab records a new visit after 30 minutes of inactivity, using a tab-local timestamp. With storage blocked the visit is skipped. Tests count accepted readings, including visits to unreadable pages. The dashboard separates tests with a complete capture from failed reads. Provider token totals cover reading, monitoring and administrator probes from this migration onward. Unreported token counts are marked as missing. Tokens do not establish the final invoice.

## Finding the relevant page

After confirmation outside demo mode, a reading can use Context.dev. Catalogue choices authorize only the selected pages. For a pasted address, SilentDiff first checks the publisher and each redirect. It requests Markdown via `/web/scrape` for accessible public pages without a query string. It compares the usable copies against the question and keeps one source text per page. For an unlisted site, `/web/search` looks for the topic on the publisher’s domain. If the search is empty, `/web/urls` can locate the document. The reader checks the resulting URL and retrieves the document before citing it. It never treats a snippet as evidence.

Each reading covers at most three pages. These can trigger up to three scrapes, one search and one URL listing. Each call reserves a credit against the shared monthly allowance first, with no account or watch attached. A failed or unmeasured response keeps its reservation unless the provider confirms the cost or the error is explicitly free. A complete direct copy remains usable during provider outages.

## How a conclusion is reached

The report is built when the page is read, from the current complete copy of each approved document. Rules and excerpts are checked in the domain module. A sentence has to match an unambiguous pattern. A keyword, a negation or a failed capture cannot become a positive conclusion.

Two comparable copies are required before a change is stated. Atelier Lumen’s terms move the unused-service refund window from 14 days to 7 days. The help page states 30 days even after use, so the sheet shows the disagreement instead of picking one number.

Positions in an excerpt are UTF-16 code units, the same indexes as `String.prototype.slice`. Each excerpt must equal that slice of the snapshot whose SHA-256 is stored with it.

Outside demo mode, a specific question can trigger a single Amazon Bedrock Converse call. Set ENABLE_AI_EXPLAINER=true, AI_PROVIDER=bedrock, AWS_BEARER_TOKEN_BEDROCK, AWS_REGION and a positive BYA_BEDROCK_DAILY_CAP. The default cap is zero. PostgreSQL reserves a slot before the request, by UTC day. A failed call consumes the slot. Overview reads, mixed regions, conflicting findings and answers already established by the rules skip the model. The model gets up to twelve relevant sentences per complete page. SilentDiff checks citation indices, numbers and common qualifiers. These checks cannot prove every interpretation. Verify the cited text.

The rejected alternative was to prepare summaries in the worker after each capture. That would couple a free public page to the scheduler and could show an undated result while a job was still running.

## Visibility, cost and the flag

`ENABLE_BEFORE_YOU_AGREE` is read only in `src/config`. When the variable is unset, it follows demo mode: on in the default demo, off when `SILENTDIFF_DEMO_MODE=false`. Set it to the exact string `false` to hide navigation, return 404 for the pages and omit them from the sitemap. The Lightsail workflow sets it to `true` by default. Other non-demo instances can opt in with the same setting.

There is no paid provider call on search, render, language change or prefetch. Demo watches do not reserve credits. Outside demo mode, confirming a watch of Atelier Lumen does nothing and does not call Context.dev. Following a real catalogue company still uses the existing subscription flow, which can spend credits only after that separate confirmation.

The form lives at /{locale}/before-you-agree/lecture. Results use an opaque receipt. The previous account route redirects here.

Public stable URLs may be indexed: `/before-you-agree` and `/before-you-agree/atelier-lumen`. Query filters and other company sheets are `noindex`.

## Storage and rollback

Run `pnpm db:migrate` before enabling the feature. Migration `0020_reading_usage.sql` stores the latest complete text and checksum per URL, with query strings omitted from the displayed address. A failed read increments the attempt counter without erasing an earlier capture. Browser hashes, question totals and pages are kept separately. There is no account link, subscription or automatic refresh. A watch pause has no effect. The global stop blocks new fetches. The admin panel reports lifetime totals. The dashboard separates confirmed Context.dev credits from pending reservations. PostgreSQL storage is independent of these credits. AWS charges are separate.

Migration `0017_clause_feedback.sql` stores short error reports outside demo mode. The table has no email and no account id. Demo mode keeps the rate limit in memory and does not write the database.

To stop new readings, set `ENABLE_BEFORE_YOU_AGREE=false` and restart. This preserves the archive and existing watches.

## Five-minute local check

```bash
pnpm install --frozen-lockfile
pnpm exec vitest run tests/before-you-agree.test.ts
pnpm dev
```

Open `http://localhost:3000/fr/before-you-agree/atelier-lumen?offer=lumen-plus`. Leave the provider keys empty. The sheet must show the annual charge, the automatic renewal, the conflicting refund passages and the earlier 14-day copy.

This summary is not legal advice.
