import type { GoogleIdentity } from "@/adapters/google-oidc";
import type { DbPool } from "@/db/pool";
import { UserSessionStore } from "@/db/user-sessions";
import type { Locale } from "@/i18n/messages";

interface Account {
  id: string;
  email: string;
}

export type GoogleAccountResult =
  | { ok: true; user: Account; needsVerification: boolean }
  | {
      ok: false;
      error:
        | "google_link_required"
        | "google_account_unavailable"
        | "signups_disabled";
    };

export class GoogleAuthStore {
  constructor(private readonly db: Pick<DbPool, "query" | "withTransaction">) {}

  async begin(fingerprint: string, lifetimeSeconds: number) {
    await this.db.query(
      `WITH expired AS (DELETE FROM google_oauth_flows WHERE expires_at <= NOW())
       INSERT INTO google_oauth_flows(fingerprint,expires_at)
       VALUES ($1,NOW()+$2::int * INTERVAL '1 second')`,
      [fingerprint, lifetimeSeconds],
    );
  }

  // Rate slots expire independently of the challenge. Consuming a challenge
  // cannot release a slot. The prefix is disjoint from all token digests.
  async beginAndroid(fingerprint: string, network: string) {
    const key = "android-rate:" + network;
    const slots = Array.from({ length: 30 }, (_, i) => key + ":" + i);
    return this.db.withTransaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
      await tx.query(
        "DELETE FROM google_oauth_flows WHERE expires_at <= NOW()",
      );
      const result = await tx.query(
        `INSERT INTO google_oauth_flows(fingerprint,expires_at)
         SELECT slot, NOW() + INTERVAL '1 minute' FROM unnest($1::text[]) AS slots(slot)
         WHERE NOT EXISTS (SELECT 1 FROM google_oauth_flows WHERE fingerprint=slot)
         LIMIT 1`,
        [slots],
      );
      if (result.rowCount !== 1) return false;
      await tx.query(
        "INSERT INTO google_oauth_flows(fingerprint,expires_at) VALUES ($1, NOW() + INTERVAL '5 minutes')",
        [fingerprint],
      );
      return true;
    });
  }

  async consume(fingerprint: string) {
    const result = await this.db.query(
      "DELETE FROM google_oauth_flows WHERE fingerprint=$1 AND expires_at>NOW()",
      [fingerprint],
    );
    return result.rowCount === 1;
  }

  async authenticate(
    identity: GoogleIdentity,
    locale: Locale,
    link: { userId: string; sessionHash: string } | undefined,
    issue: (user: Account, sessions: UserSessionStore) => Promise<void>,
    allowCreation = true,
  ): Promise<GoogleAccountResult> {
    const { subject, email, name, picture, authoritative } = identity;
    const unavailable = {
      ok: false,
      error: "google_account_unavailable",
    } as const;
    return this.db.withTransaction(async (tx) => {
      // Session creation and rotation must commit with the account change.
      const sessions = new UserSessionStore(tx);
      // Serialize the first sign-in even before a row exists. The unique indexes
      // also arbitrate concurrent registration through other sign-in methods.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        "google-account:" + subject,
      ]);
      const { rows } = await tx.query<
        Account & {
          google_user_id: string | null;
          verified: boolean;
          active: boolean;
        }
      >(
        `SELECT id,email_normalized AS email,google_user_id,
                email_verified AND email_verified_at IS NOT NULL AS verified,
                status='active' AND role='user' AS active
         FROM users WHERE google_user_id=$1 OR email_normalized=$2
         ORDER BY id FOR UPDATE`,
        [subject, email],
      );
      const account = rows[0];
      if (!account) {
        if (link || !allowCreation) return unavailable;
        const settings = await tx.query<{ allow_public_signups: boolean }>(
          "SELECT allow_public_signups FROM instance_settings WHERE id=1 FOR SHARE",
        );
        if (!settings.rows[0]?.allow_public_signups)
          return { ok: false, error: "signups_disabled" };
        const inserted = await tx.query<Account>(
          `INSERT INTO users(email_normalized,display_name,google_user_id,google_picture_url,
            preferred_locale,alert_language,email_verified,email_verified_at)
           VALUES ($1,$2,$3,$4,$5,$5,$6,CASE WHEN $6 THEN NOW() END)
           ON CONFLICT DO NOTHING RETURNING id,email_normalized AS email`,
          [email, name, subject, picture, locale, authoritative],
        );
        const user = inserted.rows[0];
        if (!user) return unavailable;
        await issue(user, sessions);
        return { ok: true, user, needsVerification: !authoritative };
      }

      if (
        rows.length !== 1 ||
        !account.active ||
        account.email !== email ||
        (account.google_user_id !== null && account.google_user_id !== subject)
      )
        return unavailable;

      if (link) {
        if (link.userId !== account.id || !account.verified) return unavailable;
        const session = await tx.query(
          `SELECT 1 FROM sessions WHERE user_id=$1 AND token_hash=$2
           AND revoked_at IS NULL AND expires_at>NOW() FOR UPDATE`,
          [link.userId, link.sessionHash],
        );
        if (session.rowCount !== 1) return unavailable;
      } else if (account.google_user_id === null) {
        return { ok: false, error: "google_link_required" };
      }

      await tx.query(
        `UPDATE users SET google_user_id=$2,google_picture_url=$3,
         display_name=CASE WHEN display_name='' THEN $4 ELSE display_name END,
         updated_at=NOW() WHERE id=$1`,
        [account.id, subject, picture, name],
      );
      const user = { id: account.id, email };
      await issue(user, sessions);
      if (link) await sessions.revoke(link.sessionHash);
      return {
        ok: true,
        user,
        needsVerification: false,
      };
    });
  }
}
