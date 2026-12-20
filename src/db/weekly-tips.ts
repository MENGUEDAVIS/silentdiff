import type { Locale } from "@/i18n/messages";
import type { DbQueryClient } from "./pool";

export class WeeklyTipsStore {
  constructor(private readonly db: DbQueryClient) {}
  async get(id: string) {
    const { rows } = await this.db.query<{
      language: Locale;
      consentedAt: Date;
    }>(
      'SELECT language,consented_at AS "consentedAt" FROM weekly_tips WHERE user_id=$1',
      [id],
    );
    const sub = rows[0];
    return {
      enabled: !!sub,
      language: sub?.language ?? null,
      consentedAt: sub?.consentedAt.toISOString() ?? null,
    };
  }
  async set(id: string, language: Locale | null) {
    if (!language) {
      await this.db.query("DELETE FROM weekly_tips WHERE user_id=$1", [id]);
      return true;
    }
    const result = await this.db.query(
      `INSERT INTO weekly_tips(user_id,language)
       SELECT id,$2 FROM users WHERE id=$1 AND status='active' AND role='user'
       AND email_verified AND email_verified_at IS NOT NULL
       ON CONFLICT(user_id) DO UPDATE SET language=excluded.language`,
      [id, language],
    );
    return result.rowCount === 1;
  }
  async unsubscribe(hash: string) {
    const result = await this.db.query(
      "DELETE FROM weekly_tips WHERE unsubscribe_hash=$1",
      [hash],
    );
    return result.rowCount === 1;
  }
  async due() {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT t.consent_id AS id FROM weekly_tips t JOIN users u ON t.user_id=u.id
       WHERE t.next_due<=now() AND u.status='active' AND u.role='user'
       AND u.email_verified AND u.email_verified_at IS NOT NULL
       ORDER BY t.next_due,t.user_id LIMIT 10`,
    );
    return rows.map((row) => row.id);
  }
  // Claim just before dispatch. Concurrent workers and interrupted sends must
  // not send a second tip. Missed weeks never generate catch-up messages.
  async claim(id: string, hash: string) {
    const { rows } = await this.db.query<{
      email: string;
      language: Locale;
      claimedAt: Date;
    }>(
      `UPDATE weekly_tips t SET next_due=now()+interval '168 hours',unsubscribe_hash=$2
       FROM users u WHERE u.id=t.user_id AND t.consent_id=$1 AND t.next_due<=now()
       AND u.status='active' AND u.role='user' AND u.email_verified AND u.email_verified_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM instance_settings WHERE id=1 AND NOT kill_switch_active)
       RETURNING u.email_normalized AS email,t.language,now() AS "claimedAt"`,
      [id, hash],
    );
    return rows[0];
  }
}
