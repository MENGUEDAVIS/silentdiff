import { catalogueRegion } from "@/application/before-you-agree";
import { validateAndNormalizePublicUrl } from "@/domain/url";
import {
  shareablePolicy,
  isCatalogueTranslation,
} from "@/domain/reading-library";
import { createHash } from "node:crypto";
import type { StoredReadingPage } from "@/application/supplied-reading";
import type { DbQueryClient } from "@/db/pool";

export interface AiUsage {
  provider: string;
  model: string;
  scope: "reading" | "monitoring" | "admin";
  inputTokens: number | null;
  outputTokens: number | null;
}

export async function writeAiUsage(db: DbQueryClient, input: AiUsage) {
  const { provider, model, scope, inputTokens, outputTokens } = input;
  for (const value of [inputTokens, outputTokens])
    if (value !== null && (!Number.isSafeInteger(value) || value < 0))
      throw new Error("Invalid AI token count.");
  await db.query(
    `INSERT INTO ai_usage AS a
     (provider,model,scope,calls,input_tokens,output_tokens,missing_input,missing_output)
     VALUES ($1,$2,$3,1,coalesce($4::bigint,0),coalesce($5::bigint,0),($4 IS NULL)::int,($5 IS NULL)::int)
     ON CONFLICT (provider,model,scope) DO UPDATE SET
       calls = a.calls + 1,
       input_tokens = a.input_tokens + excluded.input_tokens,
       output_tokens = a.output_tokens + excluded.output_tokens,
       missing_input = a.missing_input + excluded.missing_input,
       missing_output = a.missing_output + excluded.missing_output`,
    [provider, model, scope, inputTokens, outputTokens],
  );
}

export interface ReadingUsage {
  continuation?: boolean;
  readerHash: string;
  question: string;
  pages: readonly StoredReadingPage[];
  bedrockAttempts: number;
  bedrockSuccesses: number;
  fetches: number;
  createdAt: string;
}

export async function writeReadingUsage(
  tx: DbQueryClient,
  input: ReadingUsage,
  archived = false,
) {
  if (input.continuation) {
    await tx.query(
      "UPDATE reading_totals SET bedrock_attempts=bedrock_attempts+$2,bedrock_successes=bedrock_successes+$3 WHERE question=$1",
      [input.question, input.bedrockAttempts, input.bedrockSuccesses],
    );
    return;
  }
  if (input.question !== "overview")
    await tx.query(
      "INSERT INTO reading_browsers VALUES ($1) ON CONFLICT DO NOTHING",
      [input.readerHash],
    );
  await tx.query(
    `INSERT INTO reading_totals (question, requests, fetches, bedrock_attempts, bedrock_successes, measured, successful)
     VALUES ($1, 1, $2, $3, $4, 1, $5)
     ON CONFLICT (question) DO UPDATE SET
       requests = reading_totals.requests + 1,
       measured = reading_totals.measured + 1,
       successful = reading_totals.successful + excluded.successful,
       fetches = reading_totals.fetches + excluded.fetches,
       bedrock_attempts = reading_totals.bedrock_attempts + excluded.bedrock_attempts,
       bedrock_successes = reading_totals.bedrock_successes + excluded.bedrock_successes`,
    [
      input.question,
      input.fetches,
      input.bedrockAttempts,
      input.bedrockSuccesses,
      input.pages.some((page) => page.quality === "complete_capture") ? 1 : 0,
    ],
  );
  if (!archived) await archiveReadingPages(tx, input, false);
}
export async function archiveReadingPages(
  tx: DbQueryClient,
  input: Pick<ReadingUsage, "pages" | "createdAt">,
  verify = true,
) {
  // Acquire row locks in the same order even for reversed document selections.
  const pages = new Map(input.pages.map((page) => [page.canonicalUrl, page]));
  for (const canonicalUrl of [...pages.keys()].sort()) {
    const page = pages.get(canonicalUrl);
    if (!page) throw new Error("Missing reading page.");
    if (page.reused) {
      await tx.query(
        "UPDATE library_watches SET consultations=consultations+1,last_read=greatest(last_read,$2) WHERE url_hash=$1",
        [pageKey(canonicalUrl), input.createdAt],
      );
      continue;
    }
    const row = await writeReadingPage(tx, page, input.createdAt, true);
    if (verify && page.quality === "complete_capture") {
      if (
        !row ||
        row.sha256 !== page.sha256 ||
        row.normalized_text !== page.normalizedText
      )
        throw new Error("Reading version changed during capture.");
      pages.set(canonicalUrl, { ...page, normalizedText: row.normalized_text });
    }
  }
  return input.pages.map((page) => pages.get(page.canonicalUrl) ?? page);
}
export async function writeReadingPage(
  tx: DbQueryClient,
  page: StoredReadingPage,
  at: string,
  visitor: boolean,
) {
  const { canonicalUrl } = page;
  const url = new URL(canonicalUrl);
  const complete = page.quality === "complete_capture";
  const saved = await tx.query<{
    normalized_text: string | null;
    sha256: string | null;
  }>(
    `INSERT INTO reading_pages AS p
        (url_hash, display_url, attempts, captures, captured_at, sha256, normalized_text)
       VALUES ($1, $2, 1, $3, $4, $5, $6)
       ON CONFLICT (url_hash) DO UPDATE SET
         attempts = p.attempts + 1, captures = p.captures + excluded.captures,
         captured_at = greatest(p.captured_at, excluded.captured_at),
         sha256 = CASE WHEN p.captured_at IS NULL OR excluded.captured_at > p.captured_at
                       THEN excluded.sha256 ELSE p.sha256 END,
         normalized_text = CASE WHEN p.captured_at IS NULL OR excluded.captured_at > p.captured_at
                                THEN excluded.normalized_text ELSE p.normalized_text END RETURNING sha256,normalized_text`,
    [
      pageKey(canonicalUrl),
      url.origin + url.pathname,
      complete ? 1 : 0,
      complete ? at : null,
      complete ? page.sha256 : null,
      complete ? page.normalizedText : null,
    ],
  );
  if (
    complete &&
    shareablePolicy(canonicalUrl) &&
    (!page.requestedUrl ||
      page.requestedUrl === canonicalUrl ||
      isCatalogueTranslation(canonicalUrl, page.requestedUrl))
  ) {
    const version = await tx.query(
      `INSERT INTO reading_versions AS v
       (url_hash,sha256,normalized_text,title,language,captured_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (url_hash,sha256) DO UPDATE SET captured_at=excluded.captured_at,
       title=excluded.title, language=excluded.language
       WHERE v.captured_at < excluded.captured_at RETURNING sha256`,
      [
        pageKey(canonicalUrl),
        page.sha256,
        page.normalizedText,
        page.title,
        page.language ?? null,
        page.observedAt,
      ],
    );
    if (version.rowCount)
      await tx.query(
        `INSERT INTO reading_sections(url_hash,sha256,position,terms)
          SELECT url_hash,sha256,n,to_tsvector('simple',substring(normalized_text FROM n FOR 8192))
          FROM reading_versions CROSS JOIN LATERAL generate_series(1,length(normalized_text),8128) n
          WHERE url_hash=$1 AND sha256=$2
          AND NOT EXISTS (SELECT 1 FROM reading_sections WHERE url_hash=$1 AND sha256=$2)
          ON CONFLICT DO NOTHING`,
        [pageKey(canonicalUrl), page.sha256],
      );
    const region = catalogueRegion(canonicalUrl);
    const { configFingerprint } = validateAndNormalizePublicUrl(canonicalUrl);
    await tx.query(
      `INSERT INTO library_watches AS w
       (url_hash,url,fingerprint,curated,region,first_seen,last_read,checked_at,content_hash,consultations,rendered)
       VALUES ($1,$2,$3,$4,$5,$6,$6,$6,$7,$8,$9)
       ON CONFLICT(url_hash) DO UPDATE SET
       consultations=w.consultations+excluded.consultations,
       last_read=CASE WHEN $8>0 THEN greatest(w.last_read,excluded.last_read) ELSE w.last_read END,
       checked_at=greatest(w.checked_at,excluded.checked_at),
       failures=CASE WHEN excluded.checked_at>=w.checked_at THEN 0 ELSE w.failures END,
       retry_at=CASE WHEN excluded.checked_at>=w.checked_at THEN NULL ELSE w.retry_at END,
       rendered=CASE WHEN excluded.checked_at>w.checked_at THEN excluded.rendered ELSE w.rendered END,
 previous_hash=CASE WHEN excluded.checked_at>w.checked_at AND w.rendered<>excluded.rendered THEN NULL WHEN excluded.checked_at>w.checked_at AND w.content_hash<>excluded.content_hash THEN w.content_hash ELSE w.previous_hash END,
       changed_at=CASE WHEN excluded.checked_at>w.checked_at AND w.rendered<>excluded.rendered THEN NULL WHEN excluded.checked_at>w.checked_at AND w.content_hash<>excluded.content_hash THEN excluded.checked_at ELSE w.changed_at END,
       content_hash=CASE WHEN excluded.checked_at>w.checked_at THEN excluded.content_hash ELSE w.content_hash END`,
      [
        pageKey(canonicalUrl),
        canonicalUrl,
        configFingerprint,
        region !== undefined,
        region ?? null,
        at,
        page.sha256,
        visitor ? 1 : 0,
        page.extraction === "context_dev_scrape",
      ],
    );
  }
  return saved.rows[0];
}
function pageKey(url: string) {
  return createHash("sha256").update(url).digest("hex");
}

export async function searchPublicPolicies(
  db: DbQueryClient,
  url: string,
  terms: string,
  now: Date,
) {
  const origin = new URL(url).origin;
  const result = await db.query<{ display_url: unknown }>(
    `SELECT p.display_url
 FROM reading_sections s JOIN reading_versions v USING(url_hash,sha256)
 JOIN reading_pages p USING(url_hash,sha256)
 CROSS JOIN websearch_to_tsquery('simple',$1) q
 WHERE starts_with(p.display_url,$2) AND p.display_url<>$3 AND s.terms @@ q
 AND v.captured_at BETWEEN $4::timestamptz - interval '24 hours' AND $4::timestamptz
 GROUP BY p.display_url ORDER BY max(ts_rank(s.terms,q)) DESC,p.display_url LIMIT 6`,
    [terms, origin + "/", url, now.toISOString()],
  );
  return result.rows.flatMap(({ display_url }) =>
    typeof display_url === "string" &&
    URL.canParse(display_url) &&
    new URL(display_url).origin === origin &&
    shareablePolicy(display_url)
      ? [display_url]
      : [],
  );
}
export async function latestPublicPolicy(
  db: DbQueryClient,
  url: string,
  now: Date,
): Promise<unknown> {
  if (!shareablePolicy(url)) return null;
  const result = await db.query(
    `SELECT v.sha256, v.normalized_text AS "normalizedText", v.title,
 v.language, v.captured_at AS "observedAt" FROM reading_versions v
 JOIN reading_pages p ON p.url_hash=v.url_hash AND p.sha256=v.sha256
 WHERE v.url_hash=$1 AND p.display_url=$2 AND v.captured_at BETWEEN $3::timestamptz - interval '24 hours' AND $3::timestamptz`,
    [pageKey(url), url, now.toISOString()],
  );
  return result.rows[0] ?? null;
}

export async function readReadingUsage(db: DbQueryClient) {
  const totals = await db.query<{
    usefulBrowsersWeek: number;
    visits: number;
    measured: number;
    successful: number;
    reservedToday: number;
    browsers: number;
    questions: number;
    requests: number;
    fetches: number;
    attempts: number;
    successes: number;
    pages: number;
    archived: number;
  }>(`SELECT coalesce((SELECT visits FROM reading_visits),0)::int AS visits,
 (SELECT count(DISTINCT reader_hash)::int FROM reading_feedback WHERE useful AND created_at>=now()-interval '168 hours') AS "usefulBrowsersWeek",
             coalesce(sum(measured),0)::int AS measured,
             coalesce(sum(successful),0)::int AS successful,
             coalesce((SELECT reserved FROM reading_model_budget WHERE utc_day=(now() AT TIME ZONE 'UTC')::date),0) AS "reservedToday",
             (SELECT count(*)::int FROM reading_browsers) AS browsers,
             coalesce(sum(requests) FILTER (WHERE question <> 'overview'), 0)::int AS questions,
             coalesce(sum(requests), 0)::int AS requests,
             coalesce(sum(fetches), 0)::int AS fetches,
             coalesce(sum(bedrock_attempts), 0)::int AS attempts,
             coalesce(sum(bedrock_successes), 0)::int AS successes,
             (SELECT count(*)::int FROM reading_pages) AS pages,
             (SELECT count(*)::int FROM reading_pages WHERE captures > 0) AS archived
      FROM reading_totals`);
  const summary = totals.rows[0];
  if (!summary) throw new Error("Missing reading totals.");
  const credits = await db.query<{
    calls: number;
    used: number;
    reserved: number;
  }>(`
    SELECT count(*)::int AS calls,
      coalesce(sum(credits_actual) FILTER (WHERE status='settled'),0)::int AS used,
      coalesce(sum(credits_reserved) FILTER (WHERE status IN ('reserved','unconfirmed')),0)::int AS reserved
    FROM budget_ledger WHERE operation='reading' AND reference_id IS NULL AND status <> 'refunded'`);
  const context = credits.rows[0];
  if (!context) throw new Error("Missing reading credit totals.");
  const pages = await db.query<{
    url: string;
    attempts: number;
    captures: number;
  }>(`
    SELECT display_url AS url, sum(attempts)::int AS attempts, sum(captures)::int AS captures
    FROM reading_pages GROUP BY display_url ORDER BY sum(attempts) DESC, display_url LIMIT 10`);
  const distribution = await db.query<{ question: string; requests: number }>(`
    SELECT question, requests::int AS requests FROM reading_totals
    WHERE question <> 'overview' ORDER BY requests DESC, question`);
  const ai = await db.query<
    Pick<AiUsage, "provider" | "model" | "scope"> & {
      calls: number;
      inputTokens: string;
      outputTokens: string;
      missingInput: number;
      missingOutput: number;
    }
  >(`SELECT provider,model,scope,calls::int AS calls,
             input_tokens::text AS "inputTokens", output_tokens::text AS "outputTokens",
             missing_input::int AS "missingInput", missing_output::int AS "missingOutput"
      FROM ai_usage ORDER BY scope,provider,model`);
  return {
    ...summary,
    context,
    topPages: pages.rows,
    distribution: distribution.rows,
    ai: ai.rows,
  };
}
