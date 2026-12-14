import type { DbPool } from "@/db/pool";
import type { Locale } from "@/i18n/messages";

export type AccountMailPurpose = "verify_email" | "reset_password";
export class AccountMailStore {
  constructor(private readonly db: Pick<DbPool, "query" | "withTransaction">) {}

  async enqueue(input: {
    id: string;
    purpose: AccountMailPurpose;
    userId: string;
    locale: Locale;
    tokenHash: string;
    unsubscribeHash: string;
    ttlMs: number;
  }) {
    const { userId, purpose, id, tokenHash, locale, unsubscribeHash, ttlMs } =
      input;
    return this.db.withTransaction(async (tx) => {
      const user = await tx.query(
        `SELECT id FROM users WHERE id=$1 AND status='active'
         AND ($2='reset_password' OR NOT email_verified) FOR UPDATE`,
        [userId, purpose],
      );
      if (!user.rowCount) return false;
      const recent = await tx.query(
        `SELECT 1 FROM auth_tokens WHERE user_id=$1 AND purpose=$2 AND created_at>NOW()-INTERVAL '1 minute'`,
        [userId, purpose],
      );
      if (recent.rowCount) return false;
      // A new request supersedes unsent retries, without invalidating delivered links.
      await tx.query(
        "UPDATE auth_tokens SET delivery_after=NULL WHERE user_id=$1 AND purpose=$2 AND delivery_after IS NOT NULL",
        [userId, purpose],
      );
      await tx.query(
        `INSERT INTO auth_tokens(id,user_id,purpose,token_hash,expires_at,delivery_language,delivery_after)
         VALUES ($1,$2,$3,$4,NOW()+$5*INTERVAL '1 millisecond',$6,NOW()),
                (gen_random_uuid(),$2,'unsubscribe',$7,NOW()+INTERVAL '90 days',NULL,NULL)`,
        [id, userId, purpose, tokenHash, ttlMs, locale, unsubscribeHash],
      );
      return true;
    });
  }

  async pendingIds() {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT t.id FROM auth_tokens t JOIN users u ON u.id=t.user_id
       WHERE delivery_after<=NOW() AND consumed_at IS NULL AND u.status='active'
         AND (t.purpose='reset_password' OR (t.purpose='verify_email' AND NOT u.email_verified))
         AND delivery_attempts<5 AND expires_at>NOW() ORDER BY delivery_after LIMIT 20`,
    );
    return rows.map((row) => row.id);
  }

  async claim(id: string) {
    const { rows } = await this.db.query<{
      email: string;
      locale: Locale;
      purpose: AccountMailPurpose;
      hash: string;
    }>(
      `UPDATE auth_tokens t SET delivery_attempts=delivery_attempts+1,
         delivery_after=CASE WHEN delivery_attempts<4 THEN NOW()+INTERVAL '1 minute'*POWER(2,delivery_attempts) END
       FROM users u WHERE t.id=$1 AND t.user_id=u.id AND u.status='active'
         AND (t.purpose='reset_password' OR (t.purpose='verify_email' AND NOT u.email_verified))
         AND t.delivery_after<=NOW() AND t.consumed_at IS NULL AND t.delivery_attempts<5 AND t.expires_at>NOW()
       RETURNING u.email_normalized AS email,t.delivery_language AS locale,t.purpose,t.token_hash AS hash`,
      [id],
    );
    return rows[0];
  }

  async finish(id: string) {
    await this.db.query(
      "UPDATE auth_tokens SET delivery_after=NULL WHERE id=$1",
      [id],
    );
  }

  async apply(
    tokenHash: string,
    purpose: "verify_email" | "unsubscribe",
    expectedUserId?: string,
  ) {
    const result = await this.db.query(
      `WITH consumed AS (
         UPDATE auth_tokens SET consumed_at=NOW(),delivery_after=NULL
         WHERE token_hash=$1 AND purpose=$2 AND consumed_at IS NULL AND expires_at>NOW()
           AND ($2='unsubscribe' OR (user_id=$3::uuid AND EXISTS (SELECT 1 FROM users u WHERE u.id=$3 AND u.status='active' FOR SHARE)))
         RETURNING user_id
       ) UPDATE users u SET
           email_verified=CASE WHEN $2='verify_email' THEN true ELSE email_verified END,
           email_verified_at=CASE WHEN $2='verify_email' THEN COALESCE(email_verified_at,NOW()) ELSE email_verified_at END,
           email_alerts_enabled=CASE WHEN $2='unsubscribe' THEN false ELSE email_alerts_enabled END,
           updated_at=NOW()
         FROM consumed WHERE u.id=consumed.user_id`,
      [tokenHash, purpose, expectedUserId ?? null],
    );
    return result.rowCount === 1;
  }
}
