import type { DbPool, DbQueryClient } from "@/db/pool";
import { DELETION_CODE_MINUTES } from "@/domain/account-deletion";

type Proof = {
  userId: string;
  sessionHash: string;
  codeHash: string;
};

async function lockOwner(tx: DbQueryClient, proof: Proof) {
  const result = await tx.query<{ email: string; session_id: string }>(
    `SELECT u.email_normalized AS email, s.id AS session_id
       FROM users u JOIN sessions s ON s.user_id=u.id
      WHERE u.id=$1 AND u.status='active' AND u.role='user'
        AND s.token_hash=$2 AND s.revoked_at IS NULL AND s.expires_at>NOW()
      FOR UPDATE OF u,s`,
    [proof.userId, proof.sessionHash],
  );
  return result.rows[0];
}

export class AccountDeletionStore {
  constructor(private readonly db: Pick<DbPool, "withTransaction">) {}

  async request(proof: Proof) {
    return this.db.withTransaction(async (tx) => {
      const owner = await lockOwner(tx, proof);
      if (!owner) return { status: "forbidden" } as const;
      const result = await tx.query(
        `INSERT INTO account_deletion_requests (user_id,session_id,code_hash,expires_at)
         VALUES ($1,$2,$3,NOW()+$4*INTERVAL '1 minute')
         ON CONFLICT(user_id) DO UPDATE SET
           session_id=excluded.session_id,code_hash=excluded.code_hash,created_at=NOW(),
           expires_at=excluded.expires_at,attempts=0
         WHERE account_deletion_requests.created_at<=NOW()-INTERVAL '1 minute'`,
        [proof.userId, owner.session_id, proof.codeHash, DELETION_CODE_MINUTES],
      );
      if (result.rowCount !== 1) return { status: "limited" } as const;
      return { status: "ready", email: owner.email } as const;
    });
  }

  async confirm(proof: Proof) {
    return this.db.withTransaction(async (tx) => {
      const owner = await lockOwner(tx, proof);
      if (!owner) return false;
      const challenge = await tx.query<{ valid: boolean }>(
        `UPDATE account_deletion_requests SET attempts=attempts+1
         WHERE user_id=$1 AND session_id=$2 AND attempts<5 AND expires_at>NOW()
         RETURNING code_hash=$3 AS valid`,
        [proof.userId, owner.session_id, proof.codeHash],
      );
      if (!challenge.rows[0]?.valid) return false;
      // Legacy sign-in links have no foreign key to users.
      await tx.query("DELETE FROM magic_links WHERE email_normalized=$1", [
        owner.email,
      ]);
      // Foreign keys remove only this user's private rows. Shared observations
      // and other subscribers survive. The scheduler reconciles unused monitors.
      const deleted = await tx.query(
        "DELETE FROM users WHERE id=$1 AND role='user' AND status='active'",
        [proof.userId],
      );
      if (deleted.rowCount !== 1)
        throw new Error("Could not complete account deletion.");
      return true;
    });
  }
}
