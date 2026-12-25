import { ContextWebUnavailable } from "@/adapters/web-context-dev";
import { setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { DbQueryClient } from "./pool";
import { mappedHelpHost, researchCandidate } from "@/domain/reading-research";
import { publicDomain } from "@/domain/url";

type Link = { readonly url: string; readonly title: string };
const linksSchema = z.array(z.string().url()).max(1500);
function asLinks(urls: readonly string[]) {
  return urls.map((url) => ({ url, title: "" }));
}

// Store only navigable public candidates and the discovered help origin.
// Regional and question-specific filtering is repeated on each use.
function publicLinks(domain: string, host: string, rows: readonly Link[]) {
  const source = new URL("https://" + domain + "/");
  const links = new Set<string>();
  const help = host === domain ? mappedHelpHost(domain, rows) : undefined;
  if (help) links.add("https://" + help + "/");
  for (const row of rows) {
    const candidate = researchCandidate(source, row.url);
    if (!candidate) continue;
    const link = candidate.url;
    const url = new URL(link);
    if (
      url.port ||
      (host !== domain &&
        url.hostname !== host &&
        publicDomain(link) !== domain)
    )
      continue;
    const path = decodeURIComponent(url.pathname);
    if (
      path === "/" ||
      /@|(?:^|[-_/])(?:password|signin|signup|reset|invite|token|session|auth|oauth|verify|verification|credentials|private|secret|related|profile|tickets?|requests?|settings|sign-in)(?:[-_/]|$)|[a-z0-9]{40,}/iu.test(
        path,
      )
    )
      continue;
    if (links.size >= 1500) break;
    // Never retain free-form titles, snippets or descriptions in shared storage.
    links.add(link);
  }
  return [...links].sort();
}
export class ResearchMaps {
  constructor(private readonly db: DbQueryClient) {}
  async due(now: Date) {
    return (
      await this.db.query<{ domain: string; host: string }>(
        `
   SELECT domain,host FROM research_maps WHERE refresh_at<=$1
    AND last_read>$1::timestamptz-interval '30 days'
    AND (retry_at IS NULL OR retry_at<=$1) AND (lease_until IS NULL OR lease_until<=clock_timestamp())
    ORDER BY refresh_at,domain,host LIMIT 2`,
        [now],
      )
    ).rows;
  }
  async load(
    domain: string,
    host: string,
    now: Date,
    fetch: () => Promise<readonly Link[]>,
    background = false,
  ): Promise<readonly Link[]> {
    if (
      publicDomain(domain) !== domain ||
      (host !== domain &&
        mappedHelpHost(domain, [{ url: "https://" + host + "/" }]) !== host)
    )
      throw Error("Invalid map host");
    if (!background)
      await this.db.query(
        `
    INSERT INTO research_maps AS m(domain,host,last_read,refresh_at)VALUES($1,$2,$3,$3)
    ON CONFLICT(domain,host) DO UPDATE SET last_read=greatest(m.last_read,excluded.last_read)`,
        [domain, host, now],
      );
    // A short lease prevents concurrent workers and readers paying for the same map.
    // Never keep a transaction or connection open during the network call.
    const cached = async () => {
      const { rows } = await this.db.query<{
        links: unknown;
        busy: boolean;
        usable: boolean;
      }>(
        `SELECT links,lease_until>clock_timestamp() AS busy,checked_at>$3::timestamptz-interval '7 days' AS usable FROM research_maps WHERE domain=$1 AND host=$2`,
        [domain, host, now],
      );
      return rows[0];
    };
    const token = randomUUID();
    const claim = await this.db.query(
      `UPDATE research_maps SET lease=$4,lease_until=clock_timestamp()+interval '2 minutes'
    WHERE domain=$1 AND host=$2 AND refresh_at<=$3 AND (retry_at IS NULL OR retry_at<=$3)
    AND (lease_until IS NULL OR lease_until<=clock_timestamp()) RETURNING host`,
      [domain, host, now, token],
    );
    if (!claim.rowCount) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const state = await cached();
        if (state?.usable) return asLinks(linksSchema.parse(state.links));
        if (background || !state?.busy) return [];
        if (attempt < 5) await wait(50 * 2 ** attempt);
      }
      throw Error("Map refresh already running");
    }
    try {
      const raw = await fetch();
      const links = publicLinks(domain, host, raw);
      if (!raw.length) throw new ContextWebUnavailable("Empty domain map");
      const saved = await this.db.query(
        `UPDATE research_maps SET
        changed_at=CASE WHEN checked_at IS NOT NULL AND links<>$5::jsonb THEN $3 ELSE changed_at END,
        links=$5::jsonb,checked_at=$3,refresh_at=$3::timestamptz+interval '24 hours',
        lease=NULL,lease_until=NULL,retry_at=NULL
        WHERE domain=$1 AND host=$2 AND lease=$4 AND (checked_at IS NULL OR jsonb_array_length($5::jsonb)>0 OR links='[]')`,
        [domain, host, now, token, JSON.stringify(links)],
      );
      if (!saved.rowCount)
        throw new ContextWebUnavailable("Incomplete or superseded map");
      return asLinks(links);
    } catch (error) {
      await this.db.query(
        `UPDATE research_maps SET lease=NULL,lease_until=NULL,retry_at=$3::timestamptz+interval '1 hour'
       WHERE domain=$1 AND host=$2 AND lease=$4`,
        [domain, host, now, token],
      );
      if (
        !background &&
        error instanceof ContextWebUnavailable &&
        (!error.status || error.status >= 500)
      ) {
        const state = await cached();
        if (state?.usable) return asLinks(linksSchema.parse(state.links));
      }
      throw error;
    }
  }
}
