import { createHash } from "node:crypto";
import type { z } from "zod";
import type { suggestionSchema } from "@/application/suggestions";
import type { Inbox, Review } from "@/domain/suggestions";
import { cameroon } from "@/data/cameroon";
import type { DbPool, DbQueryClient } from "./pool";
type Input = z.infer<typeof suggestionSchema>;
const pageSize = 20;

async function purge(db: DbQueryClient) {
  await db.query(
    "DELETE FROM suggestion_limits WHERE window_start < date_trunc('hour',now())",
  );
  await db.query(
    "DELETE FROM source_suggestions WHERE created_at < now()-interval '90 days'",
  );
}

export class SuggestionStore {
  constructor(private db: Pick<DbPool, "query" | "withTransaction">) {}
  async purgeExpired() {
    await this.db.withTransaction(purge);
  }
  async submit(s: Input, network: string) {
    const normalized = s.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "");
    const fingerprint = createHash("sha256")
      .update(
        JSON.stringify([
          s.kind,
          s.country,
          normalized,
          s.category,
          s.kind === "correction" ? s.reason.toLowerCase() : "",
        ]),
      )
      .digest("hex");
    return this.db.withTransaction(async (tx) => {
      await purge(tx);
      for (const [bucket, max] of [
        [network, 5],
        ["all", 120],
      ] as const) {
        const claim = await tx.query(
          `INSERT INTO suggestion_limits AS l(window_start,bucket,attempts)
    VALUES(date_trunc('hour',now()),$1,1)
    ON CONFLICT(window_start,bucket) DO UPDATE SET attempts=l.attempts+1 WHERE l.attempts<$2`,
          [bucket, max],
        );
        if (!claim.rowCount) return false;
      }
      await tx.query(
        `INSERT INTO source_suggestions(fingerprint,kind,name,country,website,category,reason)
   VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(fingerprint) DO NOTHING`,
        [
          fingerprint,
          s.kind,
          s.name,
          s.country,
          s.website,
          s.category,
          s.reason,
        ],
      );
      return true;
    });
  }
  async inbox(active: string[], page: number): Promise<Inbox> {
    const { rows } = await this.db.query<
      Omit<Inbox["rows"][number], "source"> & { url: string | null }
    >(
      `
    SELECT id,kind,name,country,website,category,reason,state,regional_url AS url,
      to_char(created_at AT TIME ZONE 'Africa/Douala','YYYY-MM-DD') AS created
    FROM source_suggestions WHERE created_at>=now()-interval '90 days'
    ORDER BY created_at DESC,id DESC LIMIT $1 OFFSET $2`,
      [pageSize + 1, page * pageSize],
    );
    return {
      sources: active,
      more: rows.length > pageSize,
      rows: rows.slice(0, pageSize).map(({ url, ...row }) => {
        const source = cameroon.find((c) => c.url === url)?.id ?? null;
        return {
          ...row,
          source,
          state: source && active.includes(source) ? "active" : row.state,
        };
      }),
    };
  }
  async review(change: Review, active: string[]) {
    const target = cameroon.find(
      (c) => c.id === change.source && active.includes(c.id),
    );
    if (change.state === "submitted" || (change.state === "active" && !target))
      return false;
    const result = await this.db.query(
      `
  UPDATE source_suggestions SET state=$2,regional_url=$3
  WHERE id=$1 AND created_at>=now()-interval '90 days'
    AND (($4='review' AND state<>'review')
      OR ($4 IN ('approved','rejected') AND state='review')
      OR ($4='active' AND state='approved' AND kind='company' AND country='CM'
        AND regional_url IS NULL AND EXISTS(SELECT 1 FROM regional_library WHERE url=$3)))`,
      [
        change.id,
        change.state === "active" ? "approved" : change.state,
        change.state === "active" ? target?.url : null,
        change.state,
      ],
    );
    return !!result.rowCount;
  }
}
