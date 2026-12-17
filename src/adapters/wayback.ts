import { z } from "zod";
import { validateAndNormalizePublicUrl } from "@/domain/url";

const CdxRowSchema = z.tuple([
  z.string(), // timestamp YYYYMMDDhhmmss
  z.string(), // original URL
  z.string(), // mimetype
  z.string(), // statuscode
  z.string(), // digest
]);

export interface WaybackSnapshotSummary {
  readonly source: "wayback_archive";
  readonly timestamp: string;
  readonly capturedAtUtc: string;
  readonly originalUrl: string;
  readonly archiveUrl: string;
  readonly mimeType: string;
  readonly waybackDigest: string;
}

function formatWaybackTimestampUtc(ts: string): string {
  if (!/^\d{14}$/.test(ts)) return ts;
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}:${ts.slice(12, 14)}Z`;
}

/**
 * Queries the Internet Archive Wayback Machine CDX API for historical
 * HTTP 200 captures of a validated public URL (at most one per month via collapse=timestamp:6).
 * Always labels results explicitly as `wayback_archive` so historical archives
 * are never confused with live SilentDiff observations.
 */
export async function listWaybackHistory(params: {
  readonly rawUrl: string;
  readonly limit?: number;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}): Promise<readonly WaybackSnapshotSummary[]> {
  const normalized = validateAndNormalizePublicUrl(params.rawUrl);
  const limit = Math.min(Math.max(params.limit ?? 5, 1), 10);
  const fetchFn = params.fetchImpl ?? fetch;

  const cdxUrl = new URL("https://web.archive.org/cdx/search/cdx");
  cdxUrl.searchParams.set("url", normalized.canonicalUrl);
  cdxUrl.searchParams.set("output", "json");
  cdxUrl.searchParams.set(
    "fl",
    "timestamp,original,mimetype,statuscode,digest",
  );
  cdxUrl.searchParams.set("filter", "statuscode:200");
  cdxUrl.searchParams.set("collapse", "timestamp:6");
  cdxUrl.searchParams.set("limit", String(-limit)); // negative limit = most recent N captures

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? 10_000,
  );

  try {
    const res = await fetchFn(cdxUrl.toString(), {
      redirect: "error",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Wayback CDX API returned HTTP ${res.status}`);
    }
    const raw: unknown = await res.json();
    if (!Array.isArray(raw) || raw.length <= 1) {
      return [];
    }

    const results: WaybackSnapshotSummary[] = [];
    // Row 0 is the CDX header row ["timestamp","original","mimetype","statuscode","digest"]
    for (const row of raw.slice(1)) {
      const parsed = CdxRowSchema.safeParse(row);
      if (!parsed.success) continue;
      const [timestamp, originalUrl, mimeType, , digest] = parsed.data;
      results.push(
        Object.freeze({
          source: "wayback_archive" as const,
          timestamp,
          capturedAtUtc: formatWaybackTimestampUtc(timestamp),
          originalUrl,
          archiveUrl: `https://web.archive.org/web/${timestamp}id_/${originalUrl}`,
          mimeType,
          waybackDigest: digest,
        }),
      );
    }
    return Object.freeze(results);
  } finally {
    clearTimeout(timer);
  }
}
