import { z } from "zod";
import type { DbPool, DbQueryClient } from "@/db/pool";
import { changeAreas, classifyChangeAreas } from "@/domain/change-territory";
import { countries } from "@/domain/reading-scope";
import { changeSummaries } from "@/domain/change-summary";
import {
  type DeterministicDiffResult,
  computeDeterministicDiff,
} from "@/domain/diff";
import {
  AlertReviewSchema,
  type AlertReview,
} from "@/domain/change-highlights";
import type { Locale } from "@/i18n/messages";

// Preserve the original locale strings for existing readers and old deliveries.
const cachedReview = AlertReviewSchema.optional().catch(() => {
  console.warn("Invalid cached review omitted from the comparison.");
  return undefined;
});
const summariesSchema = z.object({
  fr: z.string().optional(),
  en: z.string().optional(),
  frReview: cachedReview,
  enReview: cachedReview,
});

export interface ChangeSummary {
  readonly id: string;
  readonly companyName: string;
  readonly documentTitle: string;
  readonly sourceUrl: string;
  readonly detectedAt: string;
  readonly addedCount: number;
  readonly removedCount: number;
  readonly summary?: string | null;
  readonly areas?: readonly string[];
}

const fields = `c.id, s.company_name AS "companyName", s.document_title AS "documentTitle",
  s.canonical_url AS "sourceUrl", c.detected_at AS "detectedAt",
  c.added_count AS "addedCount", c.removed_count AS "removedCount"`;

const sources = `FROM detected_changes c
  JOIN shared_sources s ON s.id = c.shared_source_id`;

// Membership is recorded at detection, so joining an existing watch never grants older history.
const membership = `JOIN change_recipients cr ON cr.change_id = c.id
  JOIN user_subscriptions us ON us.id = cr.subscription_id AND us.shared_source_id = s.id
  JOIN users u ON u.id = us.user_id AND u.status = 'active'`;

interface ChangeRow extends Omit<ChangeSummary, "detectedAt"> {
  detectedAt: Date;
}

export class ChangeStore {
  constructor(private readonly db: Pick<DbPool, "query" | "withTransaction">) {}

  public async enqueue(
    tx: DbQueryClient,
    changeId: string,
    sourceId: string,
    diff: DeterministicDiffResult,
  ) {
    // A local preview is separate from the cached alert, which may later be explained by AI.
    await tx.query(
      "UPDATE detected_changes SET summaries=summaries || $2::jsonb WHERE id=$1",
      [
        changeId,
        JSON.stringify({
          preview: changeSummaries(diff),
          areas: changeAreas(diff),
        }),
      ],
    );
    await tx.query(
      `INSERT INTO change_recipients (change_id, subscription_id, state, language)
       SELECT $1, subscription_id, CASE WHEN u.email_alerts_enabled THEN 'pending' ELSE 'skipped' END, u.alert_language
       FROM eligible_monitor_subscriptions e JOIN users u ON u.id=e.user_id
       WHERE shared_source_id = $2 ORDER BY u.id FOR SHARE OF u`,
      [changeId, sourceId],
    );
  }

  public async listForUser(
    userId: string,
    locale: Locale = "en",
  ): Promise<readonly ChangeSummary[]> {
    const { rows } = await this.db.query<ChangeRow>(
      `SELECT ${fields}, coalesce(c.summaries->'areas','[]'::jsonb) AS areas,coalesce(CASE WHEN c.summaries ? ($2::text || 'Review') THEN c.summaries->>($2::text) END,
 c.summaries->'preview'->>($2::text),c.summaries->>($2::text)) AS summary ${sources} ${membership}
       WHERE us.user_id = $1 ORDER BY c.detected_at DESC, c.id LIMIT 100`,
      [userId, locale],
    );
    return rows.map((row) => ({
      ...row,
      detectedAt: row.detectedAt.toISOString(),
    }));
  }

  public async findForUser(userId: string, changeId: string) {
    if (!z.string().uuid().safeParse(changeId).success) return null;
    return this.read(changeId, userId);
  }

  private async read(changeId: string, userId?: string) {
    const { rows } = await this.db.query<
      ChangeRow & {
        oldText: string;
        newText: string;
        oldHash: string;
        newHash: string;
        oldDate: Date;
        summaries: unknown;
      }
    >(
      `SELECT ${fields}, c.summaries,
        a.normalized_text AS "oldText", b.normalized_text AS "newText",
        a.content_hash AS "oldHash", b.content_hash AS "newHash", a.captured_at AS "oldDate"
       ${sources}
       JOIN document_snapshots a ON a.id = c.old_snapshot_id AND a.shared_source_id = s.id
       JOIN document_snapshots b ON b.id = c.new_snapshot_id AND b.shared_source_id = s.id
       ${userId !== undefined ? membership : ""}
       WHERE c.id = $1 ${userId !== undefined ? "AND us.user_id = $2" : ""}`,
      userId !== undefined ? [changeId, userId] : [changeId],
    );
    const row = rows[0];
    if (!row) return null;
    const diff = computeDeterministicDiff(row.oldText, row.newText);
    if (diff.oldSha256 !== row.oldHash || diff.newSha256 !== row.newHash) {
      throw new Error(
        "The recorded documents do not match their fingerprints.",
      );
    }
    const summaries = summariesSchema.parse(row.summaries);
    return {
      ...row,
      diff,
      areas: changeAreas(diff),
      detectedAt: row.detectedAt.toISOString(),
      oldDate: row.oldDate.toISOString(),
      summaries,
    };
  }

  public async dueChanges(sourceId?: string) {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT c.id ${sources}
       JOIN change_recipients r ON r.change_id = c.id
       WHERE r.state = 'pending' AND r.next_attempt_at <= NOW()
         AND ($1::uuid IS NULL OR s.id = $1) AND s.status = 'active' AND NOT s.paused_by_admin
         AND EXISTS (SELECT 1 FROM instance_settings WHERE id = 1 AND NOT kill_switch_active)
       GROUP BY c.id ORDER BY MIN(r.next_attempt_at) LIMIT 20`,
      [sourceId ?? null],
    );
    return rows.map((row) => row.id);
  }

  // Lease a batch before analysis. An interrupted worker leaves recoverable rows.
  public async leaseBatch(changeId: string) {
    const rows = await this.db.withTransaction(async (tx) => {
      // Serialize selection only. A live lease also covers summary generation outside the transaction.
      const locked = await tx.query(
        "SELECT id FROM detected_changes WHERE id=$1 FOR UPDATE SKIP LOCKED",
        [changeId],
      );
      if (!locked.rowCount) return [];
      const batch = await tx.query<{
        subscriptionId: string;
        language: Locale;
        state: string;
        leaseId: string;
      }>(
        `WITH batch AS (
         SELECT subscription_id FROM change_recipients
         WHERE change_id = $1 AND state = 'pending' AND next_attempt_at <= NOW()
           AND NOT EXISTS (SELECT 1 FROM change_recipients leased
             WHERE leased.change_id=$1 AND leased.state='pending' AND leased.lease_id IS NOT NULL
             AND leased.next_attempt_at>NOW())
         ORDER BY next_attempt_at, subscription_id LIMIT 10 FOR UPDATE SKIP LOCKED
       )
       UPDATE change_recipients r SET
         state = CASE WHEN e.subscription_id IS NULL OR NOT e.email_alerts_enabled THEN 'skipped' ELSE 'pending' END,
         language = CASE WHEN r.attempts = 0 THEN COALESCE(e.alert_language, r.language) ELSE r.language END,
         lease_id = gen_random_uuid(), next_attempt_at = NOW() + INTERVAL '5 minutes'
       FROM batch LEFT JOIN eligible_monitor_subscriptions e ON e.subscription_id = batch.subscription_id
       WHERE r.change_id = $1 AND r.subscription_id = batch.subscription_id
       RETURNING r.subscription_id AS "subscriptionId", r.language, r.state, r.lease_id AS "leaseId"`,
        [changeId],
      );
      return batch.rows;
    });
    const recipients = rows.filter((r) => r.state === "pending");
    if (!recipients.length) return null;
    try {
      const change = await this.read(changeId);
      if (!change) throw new Error("Missing comparison.");
      // Compare the verified edits, never the AI summary. Keep membership
      // intact for history, skipping only delivery to an unrelated country.
      const excludedCountries = countries.filter(
        (country) => classifyChangeAreas(change.areas, country) === "other",
      );
      if (!excludedCountries.length)
        return { change, recipients, excludedCountries };
      const skipped = await this.db.query<{ subscriptionId: string }>(
        `UPDATE change_recipients r SET state='skipped', lease_id=NULL
         FROM user_subscriptions us JOIN reading_profiles p ON p.user_id=us.user_id
         WHERE r.change_id=$1 AND r.subscription_id=us.id AND r.state='pending'
           AND r.lease_id=ANY($2::uuid[]) AND p.preferences->>'country'=ANY($3::text[])
         RETURNING r.subscription_id AS "subscriptionId"`,
        [changeId, recipients.map((r) => r.leaseId), excludedCountries],
      );
      return {
        change,
        excludedCountries,
        recipients: recipients.filter(
          (r) =>
            !skipped.rows.some((s) => s.subscriptionId === r.subscriptionId),
        ),
      };
    } catch {
      // Keep unverifiable evidence out of messages and let unrelated changes proceed.
      await this.failLeases(
        changeId,
        recipients.map((row) => row.leaseId),
      );
      return { change: null, recipients };
    }
  }

  async failLeases(changeId: string, leaseIds: readonly string[]) {
    await this.db.query(
      `UPDATE change_recipients SET lease_id=NULL, attempts=attempts+1,
         state=CASE WHEN attempts=4 THEN 'failed' ELSE 'pending' END,
         next_attempt_at=NOW()+INTERVAL '1 minute'*POWER(2,attempts)
       WHERE change_id=$1 AND lease_id=ANY($2::uuid[]) AND state='pending' AND attempts<5`,
      [changeId, leaseIds],
    );
  }

  public async saveSummary(
    changeId: string,
    language: Locale,
    summary: string,
    review?: AlertReview,
  ) {
    const payload = summariesSchema.parse({
      [language]: summary,
      [language + "Review"]: review,
    });
    const { rows } = await this.db.query<{ summaries: unknown }>(
      `UPDATE detected_changes SET summaries = CASE
         WHEN summaries ? $2::text THEN summaries ELSE summaries || $3::jsonb END
       WHERE id = $1 RETURNING summaries`,
      [changeId, language, JSON.stringify(payload)],
    );
    if (!rows[0]) throw new Error("Missing change.");
    return summariesSchema.parse(rows[0].summaries);
  }

  // Recheck consent and language after analysis. Re-lease a changed language
  // before the first send. A retry must keep the original provider payload.
  public async claimSend(
    changeId: string,
    subscriptionId: string,
    leaseId: string,
    tokenHash: string,
    excludedCountries: readonly string[],
  ) {
    const { rows } = await this.db.query<{ email: string }>(
      `WITH target AS (
         SELECT e.email_normalized, e.user_id,
           r.attempts=0 AND e.alert_language<>r.language AS refresh_language
         FROM detected_changes c
         JOIN change_recipients r ON r.change_id=c.id AND r.subscription_id=$2
         JOIN shared_sources s ON s.id=c.shared_source_id
         JOIN instance_settings i ON i.id=1 AND NOT i.kill_switch_active
         LEFT JOIN eligible_monitor_subscriptions e ON e.subscription_id=$2
           AND e.shared_source_id=s.id AND e.email_alerts_enabled
           AND NOT EXISTS (SELECT 1 FROM reading_profiles p WHERE p.user_id=e.user_id
                           AND p.preferences->>'country'=ANY($5::text[]))
         WHERE c.id=$1 AND s.status='active' AND NOT s.paused_by_admin
       ), claim AS (
         UPDATE change_recipients r SET
           lease_id=NULL,
           attempts=CASE WHEN target.refresh_language THEN 0 ELSE attempts+1 END,
           next_attempt_at=CASE WHEN target.refresh_language THEN NOW() ELSE NOW()+INTERVAL '1 minute' * POWER(2,attempts) END,
           state=CASE WHEN target.user_id IS NULL THEN 'skipped' WHEN attempts=4 THEN 'failed' ELSE 'pending' END
         FROM target WHERE r.change_id=$1 AND r.subscription_id=$2 AND r.state='pending' AND r.lease_id=$4 AND attempts<5
         RETURNING target.user_id, target.email_normalized, r.attempts
       ), ready AS (
         SELECT user_id, email_normalized FROM claim WHERE user_id IS NOT NULL AND attempts>0
       ), token AS (
         INSERT INTO auth_tokens (user_id,purpose,token_hash,expires_at)
         SELECT user_id,'unsubscribe',$3,NOW()+INTERVAL '90 days' FROM ready
         ON CONFLICT (token_hash) DO NOTHING
       )
       SELECT email_normalized AS email FROM ready`,
      [changeId, subscriptionId, tokenHash, leaseId, excludedCountries],
    );
    return rows[0]?.email;
  }

  public async markSent(changeId: string, subscriptionId: string) {
    await this.db.query(
      `UPDATE change_recipients SET state='sent', sent_at=NOW()
       WHERE change_id=$1 AND subscription_id=$2`,
      [changeId, subscriptionId],
    );
  }
}
