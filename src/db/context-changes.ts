import type { ContextChangeSignal } from "@/adapters/changes-context-dev";
import type { DbQueryClient } from "@/db/pool";

export class ContextCheckStore {
  constructor(private readonly db: DbQueryClient) {}

  async hashChanged(sourceId: string, providerHash: string) {
    const result = await this.db.query(
      `SELECT 1 FROM context_change_checks
       WHERE shared_source_id=$1 AND content_hash<>$2`,
      [sourceId, providerHash],
    );
    return result.rowCount === 1;
  }

  async record(sourceId: string, signal: ContextChangeSignal, now: Date) {
    await this.db.query(
      `INSERT INTO context_change_checks
         (shared_source_id, checked_at, status, content_hash, previous_scrape_at,
          added_lines, removed_lines)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (shared_source_id) DO UPDATE SET
         checked_at=EXCLUDED.checked_at, status=EXCLUDED.status,
         content_hash=EXCLUDED.content_hash, previous_scrape_at=EXCLUDED.previous_scrape_at,
         added_lines=EXCLUDED.added_lines, removed_lines=EXCLUDED.removed_lines`,
      [
        sourceId,
        now,
        signal.status,
        signal.contentHash,
        signal.previousScrapeAt,
        signal.lines?.added ?? null,
        signal.lines?.removed ?? null,
      ],
    );
  }

  async scheduleConfirmation(sourceId: string, now: Date) {
    await this.db.query(
      `UPDATE shared_sources SET failed_checks=0, last_failed_at=NULL,
         recheck_at=LEAST(recheck_at,$2::timestamptz + interval '5 minutes')
       WHERE id=$1`,
      [sourceId, now],
    );
  }

  async retryIncomplete(sourceId: string, now: Date) {
    // Keep the last successful timestamp intact. Short retries are bounded,
    // then the source returns to its normal interval until it recovers.
    await this.db.query(
      `WITH failure AS (
       UPDATE shared_sources SET failed_checks=LEAST(5,failed_checks+1),last_failed_at=$2::timestamptz,
         recheck_at=$2::timestamptz + CASE
           WHEN failed_checks<4 THEN interval '5 minutes' * POWER(2,failed_checks)
           WHEN check_frequency='weekly' THEN interval '7 days'
           ELSE interval '1 day' END
       WHERE id=$1 RETURNING failed_checks
       )
       INSERT INTO monitor_notices(subscription_id,language)
       SELECT e.subscription_id,u.alert_language
       FROM failure JOIN eligible_monitor_subscriptions e ON e.shared_source_id=$1
       JOIN users u ON u.id=e.user_id
       WHERE failure.failed_checks=2 AND u.email_alerts_enabled
       ORDER BY u.id FOR SHARE OF u
       ON CONFLICT (subscription_id) DO UPDATE SET
         notice_id=EXCLUDED.notice_id,language=EXCLUDED.language,queued_at=NOW(),
         attempts=0,next_attempt_at=NOW(),sent_at=NULL
       WHERE monitor_notices.queued_at <= NOW()-INTERVAL '1 day'`,
      [sourceId, now],
    );
  }

  async clearConfirmation(sourceId: string) {
    await this.db.query(
      "UPDATE shared_sources SET recheck_at=NULL,failed_checks=0,last_failed_at=NULL WHERE id=$1",
      [sourceId],
    );
  }
}
