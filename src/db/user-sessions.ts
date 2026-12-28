import type { DbPool } from "@/db/pool";

export class UserSessionStore {
  constructor(private readonly db: Pick<DbPool, "query">) {}

  async issue(userId: string, tokenHash: string, expiresAt: number) {
    const result = await this.db.query(
      `WITH expired AS (DELETE FROM sessions WHERE expires_at<=NOW())
       INSERT INTO sessions(user_id,token_hash,expires_at)
       SELECT id,$2,to_timestamp($3) FROM users
       WHERE id=$1 AND status='active' AND role='user'`,
      [userId, tokenHash, expiresAt],
    );
    if (result.rowCount !== 1) throw new Error("Inactive user session.");
  }

  async active(userId: string, tokenHash: string) {
    const result = await this.db.query(
      `SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
       WHERE s.user_id=$1 AND s.token_hash=$2 AND s.revoked_at IS NULL AND s.expires_at>NOW()
       AND u.status='active' AND u.role='user'`,
      [userId, tokenHash],
    );
    return result.rowCount === 1;
  }

  async legacyActive(userId: string, email: string, issuedAt: number) {
    const result = await this.db.query(
      `SELECT 1 FROM users u WHERE u.id=$1 AND u.email_normalized=$2
       AND u.status='active' AND u.role='user'
       AND (u.password_changed_at IS NULL OR u.password_changed_at < to_timestamp($3))
       AND NOT EXISTS (
         SELECT 1 FROM auth_tokens t WHERE t.user_id=u.id AND t.purpose='reset_password'
           AND t.consumed_at >= to_timestamp($3)
       )`,
      [userId, email, issuedAt],
    );
    return result.rowCount === 1;
  }

  async revoke(tokenHash: string) {
    await this.db.query(
      "UPDATE sessions SET revoked_at=NOW() WHERE token_hash=$1 AND revoked_at IS NULL",
      [tokenHash],
    );
  }
}
