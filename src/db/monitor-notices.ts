import type { DbQueryClient } from "@/db/pool";
import type { Locale } from "@/i18n/messages";

export class MonitorNoticeStore {
  constructor(private readonly db: DbQueryClient) {}

  // Resolve the sole recipient in PostgreSQL. Concurrent requests share one cooldown.
  async reserveTest(userId: string) {
    const { rows } = await this.db.query<{
      email: string;
      language: Locale;
      reserved: boolean;
    }>(
      `WITH owner AS (
         SELECT id,email_normalized,alert_language FROM users
         WHERE id=$1 AND status='active' AND email_verified AND email_verified_at IS NOT NULL
       ), reserved AS (
         INSERT INTO alert_test_requests(user_id) SELECT id FROM owner
         ON CONFLICT(user_id) DO UPDATE SET requested_at=NOW()
         WHERE alert_test_requests.requested_at<=NOW()-interval '10 minutes'
         RETURNING user_id
       )
       SELECT email_normalized AS email,alert_language AS language,
              EXISTS(SELECT 1 FROM reserved) AS reserved FROM owner`,
      [userId],
    );
    return rows[0];
  }

  async due() {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT notice_id AS id FROM monitor_notices
       WHERE next_attempt_at<=NOW() ORDER BY next_attempt_at,subscription_id LIMIT 50`,
    );
    return rows.map((row) => row.id);
  }

  // One atomic claim per attempt. Check consent, membership and recovery again
  // just before sending. A crash can only replay the same provider message.
  async claim(id: string, tokenHash: string) {
    const { rows } = await this.db.query<{
      email: string;
      language: Locale;
      sourceUrl: string;
    }>(
      `WITH target AS (
          SELECT n.subscription_id,e.email_normalized,e.user_id,s.canonical_url,
              e.user_id IS NOT NULL AND s.failed_checks>=2 AND s.status='active'
                AND NOT s.paused_by_admin AS eligible
          FROM monitor_notices n
          JOIN instance_settings i ON i.id=1 AND NOT i.kill_switch_active
          LEFT JOIN eligible_monitor_subscriptions e ON e.subscription_id=n.subscription_id
            AND e.email_alerts_enabled
          LEFT JOIN shared_sources s ON s.id=e.shared_source_id
          WHERE n.notice_id=$1
       ), claim AS (
          UPDATE monitor_notices n SET
            attempts=attempts+1,
            next_attempt_at=CASE WHEN target.eligible AND attempts<2
              THEN NOW()+interval '5 minutes' * POWER(2,attempts) END
          FROM target WHERE n.subscription_id=target.subscription_id AND n.notice_id=$1
            AND n.next_attempt_at<=NOW() AND n.attempts<3
          RETURNING n.language,target.*
       ), token AS (
          INSERT INTO auth_tokens(user_id,purpose,token_hash,expires_at)
          SELECT user_id,'unsubscribe',$2,NOW()+interval '90 days' FROM claim WHERE eligible
          ON CONFLICT(token_hash) DO NOTHING
       )
       SELECT email_normalized AS email,language,canonical_url AS "sourceUrl"
       FROM claim WHERE eligible`,
      [id, tokenHash],
    );
    return rows[0];
  }

  async sent(id: string) {
    await this.db.query(
      "UPDATE monitor_notices SET sent_at=NOW(),next_attempt_at=NULL WHERE notice_id=$1",
      [id],
    );
  }
}
