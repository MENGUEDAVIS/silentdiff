import type { Version as PublicVersion } from "@/application/footprint-evidence";
import { RegionalStore } from "./regional";
import { cameroon, type Coverage } from "@/data/cameroon";
import { publicDomain } from "@/domain/url";
import { selectChangeExcerpts } from "@/domain/change-highlights";
import { changeSummaries } from "@/domain/change-summary";
import { computeDeterministicDiff } from "@/domain/diff";
import { shareablePolicy } from "@/domain/reading-library";
import type { DbPool } from "./pool";
import type { StoredReadingPage } from "@/application/supplied-reading";
import { writeReadingPage } from "./reading-usage";
import type { ContextChangeSignal } from "@/adapters/changes-context-dev";

export type LibraryMode = "auto" | "daily" | "weekly" | "paused";
interface Target {
  id: string;
  url: string;
  permanent: boolean;
  provision: boolean;
  due: boolean;
  title: string;
}
export interface LibraryDocument {
  id: string;
  url: string;
  title: string;
  region: string | null;
  mode: LibraryMode;
  permanent: boolean;
  checked: string;
  changed: string | null;
  consultations: number;
  versions: number;
  failures: number;
  requested: boolean;
  remote: boolean;
  subscribers: number;
  reserved: number;
  used: number;
}

type Client = Pick<DbPool, "query" | "withTransaction">;
const due = `w.refresh_requested OR coalesce(w.retry_at,
  w.checked_at + CASE WHEN w.permanent OR (w.mode='auto' AND EXISTS(SELECT 1 FROM regional_library r WHERE r.url=w.url)) OR (w.mode='auto' AND w.first_seen > $1::timestamptz-interval '7 days')
    THEN interval '1 day' ELSE interval '7 days' END) <= $1::timestamptz`;
const provision = `w.permanent AND s.context_monitor_id IS NULL AND NOT coalesce(s.uses_context_changes,false)
  AND (w.provision_after IS NULL OR w.provision_after <= $1::timestamptz)`;

export class LibraryStore {
  readonly alerts: RegionalStore;
  constructor(private db: Client) {
    this.alerts = new RegionalStore(db);
  }
  async publicVersions(references: readonly { url: string; quote?: string }[]) {
    return (
      await this.db.query<PublicVersion>(
        `
      SELECT w.url,q.quote, v.sha256, v.captured_at AS captured,
        coalesce(strpos(v.normalized_text,q.quote)>0,false) AS matches,
        coalesce(v.captured_at BETWEEN now()-interval '24 hours' AND now()
          AND w.mode<>'paused' AND w.failures=0 AND NOT coalesce(s.paused_by_admin,false),false) AS recent
      FROM unnest($1::text[],$2::text[]) AS q(url,quote)
      JOIN library_watches w ON w.url=q.url
      LEFT JOIN reading_versions v ON v.url_hash=w.url_hash AND v.sha256=w.content_hash
      LEFT JOIN shared_sources s ON s.canonical_url=w.url`,
        [references.map((r) => r.url), references.map((r) => r.quote ?? null)],
      )
    ).rows;
  }
  async regional(withChanges = false) {
    return (
      await this.db.query<
        Coverage & { before: string | null; after: string | null }
      >(
        `SELECT r.url,to_char(w.checked_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS checked,
to_char(w.changed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS changed,
EXISTS (SELECT FROM regional_publications p WHERE p.url=r.url AND p.observed_at=w.changed_at) AS published,
v.normalized_text AS before,n.normalized_text AS after,
coalesce(w.mode='paused',false) OR coalesce(s.paused_by_admin,false) AS paused,
coalesce(w.failures>0,false) OR (w.url IS NULL AND r.retry_at IS NOT NULL) AS failed
FROM regional_library r LEFT JOIN library_watches w ON w.url=r.url LEFT JOIN shared_sources s ON s.canonical_url=r.url
LEFT JOIN reading_versions v ON $2 AND v.url_hash=w.url_hash AND v.sha256=w.previous_hash
LEFT JOIN reading_versions n ON $2 AND w.previous_hash IS NOT NULL AND n.url_hash=w.url_hash AND n.sha256=w.content_hash
WHERE r.url=ANY($1::text[])`,
        [cameroon.map((c) => c.url), withChanges],
      )
    ).rows.map(({ before, after, ...row }) =>
      before && after
        ? {
            ...row,
            excerpts: selectChangeExcerpts(
              computeDeterministicDiff(before, after),
              4,
              260,
            ).map(({ kind, text }) => ({ kind, text })),
          }
        : row,
    );
  }
  async setRegional(id: string, enabled: boolean) {
    const source = cameroon.find((c) => c.id === id);
    if (!source) throw new Error("Unknown regional source");
    await this.db.query(
      enabled
        ? "INSERT INTO regional_library(url) VALUES($1) ON CONFLICT DO NOTHING"
        : "DELETE FROM regional_library WHERE url=$1",
      [source.url],
    );
  }
  async claimRegional(now: Date, url: string) {
    return (
      await this.db.query<{ url: string }>(
        `UPDATE regional_library r SET retry_at=$1::timestamptz+interval '1 day'
WHERE (retry_at IS NULL OR retry_at<=$1) AND url=$2
AND NOT EXISTS(SELECT 1 FROM library_watches w WHERE w.url=r.url)
AND NOT EXISTS(SELECT 1 FROM shared_sources s WHERE s.canonical_url=r.url AND s.paused_by_admin)
RETURNING url`,
        [now, url],
      )
    ).rowCount;
  }
  async seedRegional(page: StoredReadingPage) {
    if (
      page.quality !== "complete_capture" ||
      page.extraction !== "context_dev_scrape" ||
      !cameroon.some((c) => c.url === page.canonicalUrl)
    )
      return false;
    return this.db.withTransaction(async (tx) => {
      const active = await tx.query(
        "SELECT url FROM regional_library WHERE url=$1 FOR UPDATE",
        [page.canonicalUrl],
      );
      if (!active.rowCount) return false;
      await writeReadingPage(tx, page, page.observedAt, false);
      return true;
    });
  }
  async targets(now: Date, canProvision: boolean, id?: string) {
    const result = await this.db.query<Target>(
      `
   SELECT w.url_hash AS id,w.url,w.permanent,v.title,(${due}) AS due,
     ($2 AND ${provision}) AS provision
   FROM library_demand w JOIN reading_versions v ON v.url_hash=w.url_hash AND v.sha256=w.content_hash
   LEFT JOIN shared_sources s ON s.canonical_url=w.url
   WHERE (w.consultations>0 OR w.mode<>'auto' OR w.refresh_requested OR EXISTS(SELECT 1 FROM regional_library r WHERE r.url=w.url))
    AND w.mode<>'paused' AND NOT coalesce(s.paused_by_admin,false)
     AND (s.context_monitor_id IS NULL OR s.context_monitor_state<>'active')
     AND NOT EXISTS(SELECT 1 FROM eligible_monitor_subscriptions WHERE shared_source_id=s.id)
     AND ($3::text IS NULL OR w.url_hash=$3)
     AND ((${due}) OR ($2 AND ${provision}))
   ORDER BY w.refresh_requested DESC,w.checked_at,w.url_hash LIMIT 8`,
      [now, canProvision, id ?? null],
    );
    return result.rows;
  }
  async watch(url: string) {
    const result = await this.db.query<{ rendered: boolean }>(
      "SELECT rendered FROM library_watches WHERE url=$1 AND mode<>'paused'",
      [url],
    );
    return result.rows[0];
  }
  async deferProvision(id: string, now: Date) {
    await this.db.query(
      "UPDATE library_watches SET provision_after=$2::timestamptz+interval '1 day' WHERE url_hash=$1",
      [id, now],
    );
  }
  async failure(url: string, now: Date) {
    await this.db.query(
      `UPDATE library_watches SET failures=failures+1,refresh_requested=false,
    retry_at=$2::timestamptz+CASE WHEN failures=0 THEN interval '15 minutes' WHEN failures=1 THEN interval '1 hour' ELSE interval '1 day' END
    WHERE url=$1 AND mode<>'paused' AND checked_at <= $2`,
      [url, now],
    );
  }
  async capture(page: StoredReadingPage, signal?: ContextChangeSignal | null) {
    return this.db.withTransaction(async (tx) => {
      const state = await tx.query<{ content_hash: string }>(
        `SELECT content_hash FROM library_watches WHERE url=$1 AND mode<>'paused' AND checked_at<=$2`,
        [page.canonicalUrl, page.observedAt],
      );
      const old = state.rows[0];
      if (!old || page.quality !== "complete_capture") return;
      await writeReadingPage(tx, page, page.observedAt, false);
      if (old.content_hash !== page.sha256)
        await tx.query(
          `UPDATE research_maps SET refresh_at=least(refresh_at,$2)
        WHERE (domain=$1 OR host=$1) AND checked_at<$2`,
          [publicDomain(page.canonicalUrl), page.observedAt],
        );
      await tx.query(
        `UPDATE library_watches SET refresh_requested=false,last_signal=coalesce($2,last_signal),
    retry_at=CASE WHEN $2='changed' AND $3 THEN checked_at+interval '5 minutes' ELSE NULL END
    WHERE url=$1 AND checked_at=$4`,
        [
          page.canonicalUrl,
          signal?.status ?? null,
          old.content_hash === page.sha256,
          page.observedAt,
        ],
      );
    });
  }
  async comparison(
    page: StoredReadingPage,
  ): Promise<StoredReadingPage["comparison"]> {
    if (
      page.quality !== "complete_capture" ||
      !shareablePolicy(page.canonicalUrl) ||
      (page.requestedUrl && page.requestedUrl !== page.canonicalUrl)
    )
      return;
    const { rows } = await this.db.query<{
      changed_at: Date;
      normalized_text: string;
      sha256: string;
    }>(
      `
 SELECT w.changed_at,v.normalized_text,v.sha256 FROM library_watches w JOIN reading_versions v
 ON v.url_hash=w.url_hash AND v.sha256=w.previous_hash
 WHERE w.url=$1 AND w.content_hash=$2 AND w.changed_at<=$3`,
      [page.canonicalUrl, page.sha256, page.observedAt],
    );
    const old = rows[0];
    if (!old) return;
    const diff = computeDeterministicDiff(
      old.normalized_text,
      page.normalizedText,
    );
    if (
      diff.oldSha256 !== old.sha256 ||
      diff.newSha256 !== page.sha256 ||
      !diff.hasChanges
    )
      return;
    const excerpts = selectChangeExcerpts(diff, 6, 450);
    const sample = (kind: "removed" | "added") =>
      excerpts.filter((row) => row.kind === kind).map((row) => row.text);
    // Keep the original block boundaries. Omitted lines cannot support a claim.
    const visible = new Map(excerpts.map((row) => [row.index, row.text]));
    const preview = {
      ...diff,
      lines: diff.lines.map((line, index) => ({
        ...line,
        text: visible.get(index) ?? "",
        kind: visible.has(index) ? line.kind : ("context" as const),
      })),
    };
    const removed = sample("removed"),
      added = sample("added");
    if (removed.length || added.length)
      return {
        summary: changeSummaries(preview),
        observedAt: old.changed_at.toISOString(),
        removed,
        added,
      };
  }
  async list() {
    const { rows } = await this.db.query<LibraryDocument>(`
   SELECT w.url_hash AS id,w.url,w.mode,w.region,w.permanent,v.title,w.failures,
   w.consultations::int AS consultations,w.refresh_requested AS requested,
   to_char(w.checked_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS checked,
   to_char(w.changed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS changed,
   coalesce(s.context_monitor_state='active',false) AS remote,
   (SELECT count(*)::int FROM eligible_monitor_subscriptions WHERE shared_source_id=s.id) AS subscribers,
   (SELECT count(*)::int FROM reading_versions WHERE url_hash=w.url_hash) AS versions,
   coalesce(costs.used,0) AS used,coalesce(costs.reserved,0) AS reserved
   FROM library_demand w JOIN reading_versions v ON v.url_hash=w.url_hash AND v.sha256=w.content_hash
   LEFT JOIN shared_sources s ON s.canonical_url=w.url
   LEFT JOIN (SELECT split_part(reference_id,':',1) AS fingerprint,coalesce(sum(credits_reserved) FILTER(WHERE status IN ('reserved','unconfirmed')),0)::int AS reserved,
   coalesce(sum(credits_actual) FILTER(WHERE status='settled'),0)::int AS used FROM budget_ledger
   WHERE operation IN ('monitor','context_changes','reading') AND reference_id IS NOT NULL
   AND period_month=to_char(now() AT TIME ZONE 'UTC','YYYY-MM') GROUP BY 1) costs ON costs.fingerprint=w.fingerprint
   ORDER BY w.failures DESC,w.last_read DESC,w.url`);
    return rows;
  }
  async url(id: string) {
    return (
      await this.db.query<{ url: string }>(
        "SELECT url FROM library_watches WHERE url_hash=$1",
        [id],
      )
    ).rows[0]?.url;
  }
  async set(url: string, action: LibraryMode | "refresh", now: Date) {
    return this.db.withTransaction(async (tx) => {
      const result = await tx.query(
        `UPDATE library_watches SET
    mode=CASE WHEN $2='refresh' THEN mode ELSE $2 END,refresh_requested=($2='refresh'),provision_after=NULL
    WHERE url=$1 AND ($2<>'refresh' OR mode<>'paused')`,
        [url, action],
      );
      if (action === "refresh" && result.rowCount)
        await tx.query(
          `UPDATE shared_sources SET recheck_at=$2
    WHERE canonical_url=$1 AND status='active' AND NOT paused_by_admin`,
          [url, now],
        );
      return result.rowCount === 1;
    });
  }
}
