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
) {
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
  // Acquire row locks in the same order even for reversed document selections.
  const pages = new Map(input.pages.map((page) => [page.canonicalUrl, page]));
  for (const canonicalUrl of [...pages.keys()].sort()) {
    const page = pages.get(canonicalUrl);
    if (!page) throw new Error("Missing reading page.");
    const url = new URL(canonicalUrl);
    const complete = page.quality === "complete_capture";
    await tx.query(
      `INSERT INTO reading_pages AS p
        (url_hash, display_url, attempts, captures, captured_at, sha256, normalized_text)
       VALUES ($1, $2, 1, $3, $4, $5, $6)
       ON CONFLICT (url_hash) DO UPDATE SET
         attempts = p.attempts + 1, captures = p.captures + excluded.captures,
         captured_at = greatest(p.captured_at, excluded.captured_at),
         sha256 = CASE WHEN p.captured_at IS NULL OR excluded.captured_at > p.captured_at
                       THEN excluded.sha256 ELSE p.sha256 END,
         normalized_text = CASE WHEN p.captured_at IS NULL OR excluded.captured_at > p.captured_at
                                THEN excluded.normalized_text ELSE p.normalized_text END`,
      [
        createHash("sha256").update(canonicalUrl).digest("hex"),
        url.origin + url.pathname,
        complete ? 1 : 0,
        complete ? input.createdAt : null,
        complete ? page.sha256 : null,
        complete ? page.normalizedText : null,
      ],
    );
  }
}

export async function readReadingUsage(db: DbQueryClient) {
  const totals = await db.query<{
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
      coalesce(sum(credits_reserved) FILTER (WHERE status='reserved'),0)::int AS reserved
    FROM budget_ledger WHERE operation='reading' AND status <> 'refunded'`);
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
