import { cameroon } from "@/data/cameroon";
import type { Locale } from "@/i18n/messages";
import type { DbPool } from "./pool";
import { computeDeterministicDiff } from "@/domain/diff";

const eligible = `u.status='active' AND u.role='user' AND u.email_verified AND u.email_verified_at IS NOT NULL AND u.email_alerts_enabled`;
const sharedOnly = `NOT EXISTS(SELECT FROM eligible_monitor_subscriptions e WHERE e.user_id=u.id AND e.shared_source_id=s.id)`;
const refreshed = `w.failures=0`;
const running = `w.mode<>'paused' AND ${refreshed} AND NOT coalesce(s.paused_by_admin,false) AND NOT i.kill_switch_active`;
const urls = cameroon.map((c) => c.url);
export class RegionalStore {
  constructor(private db: Pick<DbPool, "query" | "withTransaction">) {}
  async preferences(id: string) {
    return (
      await this.db.query<{ url: string; consentedAt: Date }>(
        'SELECT url,consented_at AS "consentedAt" FROM regional_consent WHERE user_id=$1',
        [id],
      )
    ).rows;
  }
  async observations(user: string | null, locale: Locale) {
    const { rows } = await this.db.query<{
      url: string;
      checked: Date | null;
      paused: boolean;
      failed: boolean;
      subscribed: boolean;
      observed_at: Date | null;
      summary: string | null;
    }>(
      `
 SELECT r.url,CASE WHEN v.sha256 IS NOT NULL THEN w.checked_at END AS checked,
   i.kill_switch_active OR coalesce(w.mode='paused',false) OR coalesce(s.paused_by_admin,false) AS paused,
   coalesce(w.failures>0,false) OR (w.url IS NULL AND r.retry_at IS NOT NULL) OR (w.url IS NOT NULL AND v.sha256 IS NULL) AS failed,
   c.user_id IS NOT NULL AS subscribed,p.observed_at,CASE WHEN $3='fr' THEN p.fr ELSE p.en END AS summary
 FROM regional_library r JOIN instance_settings i ON i.id=1
 LEFT JOIN library_watches w ON w.url=r.url
 LEFT JOIN reading_versions v ON v.url_hash=w.url_hash AND v.sha256=w.content_hash
 LEFT JOIN shared_sources s ON s.canonical_url=r.url
 LEFT JOIN regional_consent c ON c.url=r.url AND c.user_id=$1
 LEFT JOIN LATERAL(SELECT observed_at,fr,en FROM regional_publications WHERE url=r.url ORDER BY observed_at DESC LIMIT 1) p ON true
 WHERE r.url=ANY($2::text[])`,
      [user, urls, locale],
    );
    return rows.flatMap((r) => {
      const source = cameroon.find((c) => c.url === r.url);
      return source
        ? [
            {
              id: source.id,
              checked: r.checked?.toISOString() ?? null,
              paused: r.paused,
              failed: r.failed,
              subscribed: r.subscribed,
              change:
                r.observed_at && r.summary
                  ? { date: r.observed_at.toISOString(), text: r.summary }
                  : null,
            },
          ]
        : [];
    });
  }
  async consent(user: string, url: string, enabled: boolean) {
    if (!cameroon.some((c) => c.url === url)) return false;
    if (!enabled) {
      await this.db.query(
        "DELETE FROM regional_consent WHERE user_id=$1 AND url=$2",
        [user, url],
      );
      return true;
    }
    const result = await this.db.query(
      `INSERT INTO regional_consent(user_id,url)
 SELECT u.id,r.url FROM users u JOIN regional_library r ON r.url=$2
 JOIN library_watches w ON w.url=r.url JOIN reading_versions v ON v.url_hash=w.url_hash AND v.sha256=w.content_hash
 JOIN instance_settings i ON i.id=1 LEFT JOIN shared_sources s ON s.canonical_url=r.url
 WHERE u.id=$1 AND ${eligible} AND ${running}
 ON CONFLICT(user_id,url) DO UPDATE SET url=excluded.url`,
      [user, url],
    );
    return result.rowCount === 1;
  }
  async publish(
    input: { url: string; changed: string; fr: string; en: string },
    reviewer: string,
  ) {
    if (!cameroon.some((c) => c.url === input.url)) return false;
    return this.db.withTransaction(async (tx) => {
      const { rows } = await tx.query<{
        previous_hash: string;
        content_hash: string;
        before: string;
        after: string;
      }>(
        `
 SELECT w.previous_hash,w.content_hash,a.normalized_text AS before,b.normalized_text AS after
 FROM library_watches w JOIN regional_library r ON r.url=w.url
 JOIN reading_versions a ON a.url_hash=w.url_hash AND a.sha256=w.previous_hash
 JOIN reading_versions b ON b.url_hash=w.url_hash AND b.sha256=w.content_hash
 JOIN instance_settings i ON i.id=1 LEFT JOIN shared_sources s ON s.canonical_url=r.url
 WHERE w.url=$1 AND w.changed_at=$2 AND ${running} FOR UPDATE OF w,r`,
        [input.url, input.changed],
      );
      const row = rows[0];
      if (!row) return false;
      const diff = computeDeterministicDiff(row.before, row.after);
      if (
        !diff.hasChanges ||
        diff.oldSha256 !== row.previous_hash ||
        diff.newSha256 !== row.content_hash
      )
        return false;
      const publication = await tx.query<{ id: string }>(
        `INSERT INTO regional_publications(url,url_hash,previous_hash,content_hash,observed_at,fr,en,reviewer)
 SELECT url,url_hash,previous_hash,content_hash,changed_at,$2,$3,$4 FROM library_watches WHERE url=$1 ON CONFLICT DO NOTHING RETURNING id`,
        [input.url, input.fr, input.en, reviewer],
      );
      const id = publication.rows[0]?.id;
      if (!id) return false;
      await tx.query(
        `INSERT INTO regional_mail(publication_id,user_id,url)
 SELECT p.id,u.id,p.url FROM regional_publications p JOIN regional_consent c ON c.url=p.url AND c.consented_at<=p.observed_at
 JOIN users u ON u.id=c.user_id LEFT JOIN shared_sources s ON s.canonical_url=p.url
 WHERE p.id=$1 AND ${eligible} AND ${sharedOnly}`,
        [id],
      );
      return true;
    });
  }
  async purgeExpired() {
    await this.db
      .query(`DELETE FROM regional_mail m USING regional_publications p
    WHERE p.id=m.publication_id AND (m.next_attempt IS NULL OR p.reviewed_at<=now()-interval '7 days')`);
  }
  // A failed refresh defers mail until recovery or publication expiry.
  // Filter before LIMIT and recheck at claim time without consuming an attempt.
  async due() {
    return (
      await this.db.query<{ id: string }>(
        `SELECT m.id FROM regional_mail m JOIN library_watches w ON w.url=m.url
         WHERE m.next_attempt<=now() AND m.url=ANY($1::text[]) AND ${refreshed}
         ORDER BY m.next_attempt LIMIT 25`,
        [urls],
      )
    ).rows;
  }
  async claim(id: string, hash: string) {
    const { rows } = await this.db.query<{
      email: string;
      locale: Locale;
      url: string;
      summary: string;
    }>(
      `
 WITH target AS (
 SELECT m.id,u.id AS owner,u.email_normalized AS email,u.alert_language AS locale,m.url,
 CASE WHEN u.alert_language='fr' THEN p.fr ELSE p.en END AS summary,
 (${eligible} AND ${running} AND ${sharedOnly} AND w.changed_at=p.observed_at AND w.content_hash=p.content_hash AND p.reviewed_at>now()-interval '7 days') AS ok
 FROM regional_mail m JOIN regional_publications p ON p.id=m.publication_id
 JOIN users u ON u.id=m.user_id JOIN library_watches w ON w.url=m.url
 LEFT JOIN shared_sources s ON s.canonical_url=m.url JOIN instance_settings i ON i.id=1
 WHERE m.id=$1 AND m.url=ANY($3::text[]) AND ${refreshed}
 ), claimed AS (
 UPDATE regional_mail m SET attempts=attempts+1,next_attempt=CASE WHEN t.ok AND attempts<2 THEN now()+interval '10 minutes' END
 FROM target t WHERE m.id=t.id AND m.next_attempt<=now() AND attempts<3 RETURNING t.*
 ), token AS (
 INSERT INTO auth_tokens(user_id,purpose,token_hash,expires_at) SELECT owner,'unsubscribe',$2,now()+interval '90 days' FROM claimed WHERE ok ON CONFLICT(token_hash) DO NOTHING
 ) SELECT email,locale,url,summary FROM claimed WHERE ok`,
      [id, hash, urls],
    );
    return rows[0];
  }
  async sent(id: string) {
    await this.db.query("DELETE FROM regional_mail WHERE id=$1", [id]);
  }
}
