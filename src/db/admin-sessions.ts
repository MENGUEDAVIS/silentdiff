import type { DbQueryClient } from "./pool";

export class AdminSessionStore {
  constructor(private readonly db: DbQueryClient) {}

  async issue(
    id: string,
    previousHash: string,
    tokenHash: string,
    expiry: number,
  ) {
    // Serialize with credential updates. A stale password check cannot open a session.
    const result = await this.db.query(
      `WITH expired AS (DELETE FROM admin_sessions WHERE expires_at<=now()),
       account AS (SELECT id FROM admins WHERE id=$1 AND password_hash=$2 FOR UPDATE),
       issued AS (INSERT INTO admin_sessions(admin_id,token_hash,expires_at)
         SELECT id,$3,to_timestamp($4) FROM account RETURNING admin_id)
       INSERT INTO audit_events(actor_id,action,target_type,target_id)
       SELECT admin_id,'admin.login','admin',admin_id FROM issued`,
      [id, previousHash, tokenHash, expiry],
    );
    return result.rowCount === 1;
  }

  async active(id: string, tokenHash: string) {
    const result = await this.db.query(
      "SELECT 1 FROM admin_sessions WHERE admin_id=$1 AND token_hash=$2 AND expires_at>now()",
      [id, tokenHash],
    );
    return result.rowCount === 1;
  }

  async revoke(tokenHash: string) {
    await this.db.query(
      `WITH removed AS (DELETE FROM admin_sessions WHERE token_hash=$1 RETURNING admin_id)
       INSERT INTO audit_events(actor_id,action,target_type,target_id)
       SELECT admin_id,'admin.logout','admin',admin_id FROM removed`,
      [tokenHash],
    );
  }
}
