import { catalogueRegion } from "./before-you-agree";
import { shareablePolicy, searchTerms } from "@/domain/reading-library";
import type { ReadingContext } from "./reading-context";
import { z } from "zod";
import { readPublicHtml, compatibleReadingLink } from "@/adapters/public-html";
import type { AppConfig } from "@/config";
import type { LiveQuestion } from "@/domain/reading-questions";
import { createHash, createHmac, randomUUID } from "node:crypto";
import {
  assessCaptureQuality,
  CAPTURE_QUALITIES,
  type CaptureQuality,
} from "@/domain/capture-quality";
import { normalizeDocumentText } from "@/domain/diff";
import {
  analyzeSuppliedPages,
  preferRenderedText,
  READING_LIMIT,
  type SuppliedFinding,
  type SuppliedPage,
} from "@/domain/supplied-reading";
import { UnsafeUrlError, validateAndNormalizePublicUrl } from "@/domain/url";
import { getRuntimePostgresRepository } from "@/db/runtime";
import type { FetchedDocumentSnapshot } from "@/worker/run-monitors";

export { READING_LIMIT };
const used = new Map<string, number>();

export interface StoredReadingPage {
  readonly comparison?: {
    summary: { fr: string; en: string };
    observedAt: string;
    removed: string[];
    added: string[];
  };
  readonly reused?: boolean;
  readonly extraction?: "direct" | "context_dev_scrape";
  readonly versionId: string;
  readonly requestedUrl?: string;
  readonly region?: string;
  readonly language?: string;
  readonly canonicalUrl: string;
  readonly title: string;
  readonly observedAt: string;
  readonly quality: CaptureQuality;
  readonly sha256: string;
  readonly normalizedText: string;
}

export interface RegionalAnswer {
  area: string;
  general: boolean;
  answer: NonNullable<StoredReading["explanation"]>;
}
export interface StoredReading {
  readonly regionalAnswers?: readonly RegionalAnswer[];
  readonly question?: LiveQuestion;
  readonly prompt?: string;
  readonly explanation?: {
    text: string;
    language: "fr" | "en";
    evidence: SuppliedFinding["evidence"];
  };
  readonly id: string;
  readonly ownerUserId: string;
  readonly createdAt: string;
  readonly pages: readonly StoredReadingPage[];
  readonly findings: readonly SuppliedFinding[];
}

export interface ReadingStore {
  save(reading: StoredReading): Promise<void>;
  load(ownerUserId: string, id: string): Promise<StoredReading | null>;
}

// Next.js bundles route handlers and server pages separately. Keep the temporary
// readings in the same bounded process store, keyed by an unguessable ID.
declare global {
  var __silentdiffBrowserReadings: Map<string, StoredReading> | undefined;
}
const memory = (globalThis.__silentdiffBrowserReadings ??= new Map<
  string,
  StoredReading
>());
const MAX_BROWSER_READINGS = 64;
const MAX_STORED_CHARS = 16 * 1024 * 1024;

export function browserReadingOwner(
  config: AppConfig,
  browserId: string,
  userId?: string,
) {
  return createHmac("sha256", config.sessionSecret)
    .update(JSON.stringify(["reading", browserId, userId ?? null]))
    .digest("hex");
}

export async function visibleReading(
  config: AppConfig,
  browserId: string,
  id: string,
  userId?: string,
) {
  const reading = await memoryReadingStore().load(
    browserReadingOwner(config, browserId, userId),
    id,
  );
  return reading;
}

function summarizeByRegion(
  pages: readonly StoredReadingPage[],
  prompt?: string,
) {
  const groups = new Map<string, SuppliedPage[]>();
  for (const page of pages) {
    const key = page.region ?? "Global";
    const group = groups.get(key) ?? [];
    if (page.quality === "complete_capture" && page.normalizedText)
      group.push(page);
    groups.set(key, group);
  }
  return [...groups].map(([region, group]) => ({
    region,
    findings: group.length ? analyzeSuppliedPages(group, prompt) : [],
  }));
}

export function groupedFindings(reading: StoredReading) {
  const regions = new Set(reading.pages.map((page) => page.region ?? "Global"));
  if (regions.size > 1) return summarizeByRegion(reading.pages, reading.prompt);
  return [
    { region: reading.pages[0]?.region ?? "", findings: reading.findings },
  ];
}

export function activeReadingStore(demoMode: boolean): ReadingStore {
  if (demoMode) return memoryReadingStore();
  const repository = getRuntimePostgresRepository();
  return {
    async save(reading) {
      await repository.savePersonalReading({
        id: reading.id,
        ownerUserId: reading.ownerUserId,
        createdAt: reading.createdAt,
        pagesJson: JSON.stringify(reading.pages),
        findingsJson: JSON.stringify(reading.findings),
      });
    },
    async load(ownerUserId, id) {
      const row = await repository.loadPersonalReading(ownerUserId, id);
      return row ? readingFromRow(ownerUserId, row) : null;
    },
  };
}

export function memoryReadingStore(): ReadingStore {
  return {
    async save(reading) {
      memory.set(reading.id, reading);
      let chars = 0;
      for (const entry of memory.values())
        for (const page of entry.pages) chars += page.normalizedText.length;
      for (const [id, entry] of memory) {
        if (memory.size <= MAX_BROWSER_READINGS && chars <= MAX_STORED_CHARS)
          break;
        for (const page of entry.pages) chars -= page.normalizedText.length;
        memory.delete(id);
      }
    },
    async load(ownerUserId, id) {
      const reading = memory.get(id);
      return reading?.ownerUserId === ownerUserId ? reading : null;
    },
  };
}

function readingVersion(url: string, hash: string) {
  return createHash("sha256")
    .update(url + "|" + hash)
    .digest("hex")
    .slice(0, 32);
}

const canonicalPage = z.string().refine((raw) => {
  try {
    return validateAndNormalizePublicUrl(raw).canonicalUrl === raw;
  } catch (error) {
    if (error instanceof UnsafeUrlError) return false;
    throw error;
  }
});
const savedPage = z
  .object({
    extraction: z.enum(["direct", "context_dev_scrape"]).optional(),
    versionId: z.string().regex(/^[a-f0-9]{32}$/u),
    canonicalUrl: canonicalPage,
    requestedUrl: canonicalPage.optional(),
    language: z
      .string()
      .refine((tag) => {
        try {
          return Intl.getCanonicalLocales(tag).length === 1;
        } catch {
          return false;
        }
      })
      .optional(),
    region: z.string().max(100).optional(),
    title: z.string().max(512),
    observedAt: z.iso.datetime(),
    quality: z.enum(CAPTURE_QUALITIES),
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    normalizedText: z.string().max(MAX_STORED_CHARS),
  })
  .refine((page) => {
    if ((page.quality === "complete_capture") !== !!page.normalizedText)
      return false;
    const normalized = normalizeDocumentText(page.normalizedText);
    return (
      normalized.normalizedText === page.normalizedText &&
      normalized.sha256 === page.sha256 &&
      readingVersion(page.canonicalUrl, page.sha256) === page.versionId
    );
  });

export function readingFromRow(
  ownerUserId: string,
  row: {
    id: string;
    createdAt: string;
    pagesJson: unknown;
    findingsJson: unknown;
  },
): StoredReading | null {
  if (
    !z.uuid().safeParse(row.id).success ||
    !z.iso.datetime().safeParse(row.createdAt).success
  )
    return null;
  const pages = z.array(savedPage).min(1).max(3).safeParse(row.pagesJson);
  if (!pages.success) return null;
  // Rebuild conclusions with the current rules from verified captures only.
  return {
    id: row.id,
    ownerUserId,
    createdAt: row.createdAt,
    pages: pages.data,
    findings: singleRegionFindings(pages.data),
  };
}

function singleRegionFindings(
  pages: readonly StoredReadingPage[],
  prompt?: string,
) {
  if (new Set(pages.map((p) => p.region ?? "Global")).size !== 1) return [];
  return summarizeByRegion(pages, prompt)[0]?.findings ?? [];
}

export function resetReadingLimits(): void {
  used.clear();
  memory.clear();
}

/** Four reads for this browser and four for this network address. Either limit stops the next one. */
export function reserveAnonymousReading(
  browserId: string,
  ipHash: string,
): boolean {
  const keys = [`browser:${browserId}`, `ip:${ipHash}`];
  if (keys.some((key) => (used.get(key) ?? 0) >= READING_LIMIT)) return false;
  for (const key of keys) used.set(key, (used.get(key) ?? 0) + 1);
  return true;
}

function titleFrom(text: string, url: string, heading?: string): string {
  const { hostname, pathname } = new URL(url);
  if (hostname === "x.com" || hostname === "www.x.com") {
    if (pathname === "/") return "X";
    if (/^\/(?:[a-z]{2}\/)?privacy\/?$/u.test(pathname))
      return "X · Privacy Policy";
    if (/^\/(?:[a-z]{2}\/)?tos\/?$/u.test(pathname))
      return "X · Terms of Service";
  }
  if (heading) return heading.slice(0, 512);
  const line = text
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item.length > 2 && item.length < 120);
  return line || new URL(url).hostname;
}

const libraryRow = z.object({
  sha256: z.string(),
  normalizedText: z.string(),
  title: z.string(),
  language: z.string().nullable(),
  observedAt: z.date(),
});
export function verifiedPolicy(
  url: string,
  row: unknown,
  region?: string,
): StoredReadingPage | null {
  const parsed = libraryRow.safeParse(row);
  if (!parsed.success || !shareablePolicy(url)) return null;
  const { sha256, observedAt, language, ...fields } = parsed.data;
  const valid = savedPage.safeParse({
    ...fields,
    canonicalUrl: url,
    requestedUrl: url,
    region,
    language: language ?? undefined,
    sha256,
    observedAt: observedAt.toISOString(),
    quality: "complete_capture",
    versionId: readingVersion(url, sha256),
  });
  return valid.success ? { ...valid.data, reused: true } : null;
}

export async function collectSuppliedReading(input: {
  readonly previous?: StoredReading;
  readonly search?: (
    url: string,
    terms: string,
    now: Date,
  ) => Promise<readonly string[]>;
  readonly lookup?: (url: string, now: Date) => Promise<unknown>;
  readonly prompt?: string;
  readonly question?: LiveQuestion | "overview";
  readonly context?: ReadingContext;
  readonly holderId: string;
  readonly ownerKey?: string;
  readonly regions?: ReadonlyMap<string, string>;
  readonly ipHash: string;
  readonly rawUrl: string;
  readonly now: Date;
  readonly read: (url: string) => Promise<FetchedDocumentSnapshot>;
  readonly store: ReadingStore;
  readonly extraUrls?: readonly string[];
  readonly reserve?: (
    browserId: string,
    ipHash: string,
  ) => boolean | Promise<boolean>;
}): Promise<
  | { readonly ok: true; readonly reading: StoredReading }
  | { readonly ok: false; readonly error: "invalid_url" | "limited" }
> {
  let queue: string[];
  try {
    const urls = [input.rawUrl, ...(input.extraUrls ?? [])];
    if (urls.length > 3) return { ok: false, error: "invalid_url" };
    queue = [
      ...new Set(
        urls.map((url) => validateAndNormalizePublicUrl(url).canonicalUrl),
      ),
    ];
  } catch (error) {
    if (error instanceof UnsafeUrlError)
      return { ok: false, error: "invalid_url" };
    throw error;
  }
  const reserve = input.reserve ?? reserveAnonymousReading;
  if (!(await reserve(input.holderId, input.ipHash)))
    return { ok: false, error: "limited" };
  const observedAt = input.now.toISOString();
  const stored: StoredReadingPage[] = [];
  if (input.previous) {
    if (input.ownerKey !== input.previous.ownerUserId)
      return { ok: false, error: "invalid_url" };
    for (const page of input.previous.pages)
      stored.push({ ...page, reused: true });
    queue = [];
  }
  const seen = new Set<string>();
  for (const target of queue) {
    if (seen.has(target)) continue;
    seen.add(target);
    if (input.lookup && shareablePolicy(target)) {
      const page = verifiedPolicy(
        target,
        await input.lookup(target, input.now),
        input.regions?.get(target) ?? catalogueRegion(target),
      );
      if (
        page &&
        (input.extraUrls ||
          stored.length > 0 ||
          (input.question &&
            input.question !== "overview" &&
            analyzeSuppliedPages([page], input.prompt).some(
              (f) => f.questionId === input.question && f.evidence.length,
            )))
      ) {
        stored.push(page);
        continue;
      }
    }
    let snapshot: FetchedDocumentSnapshot;
    try {
      snapshot = await input.read(target);
    } catch (error) {
      // An unsafe redirect cannot authorize a second fetch. Other selected
      // documents can still be assessed independently.
      if (!(error instanceof UnsafeUrlError)) throw error;
      snapshot = {
        httpStatus: null,
        rawHtml: "",
        extractedText: "",
        provenance: "live_raw_html",
      };
    }
    const url = validateAndNormalizePublicUrl(
      snapshot.finalUrl || target,
    ).canonicalUrl;
    if (url !== target && seen.has(url)) continue;
    seen.add(url);
    const { page, html, eligible } = await extractReadingPage(
      snapshot,
      target,
      url,
      observedAt,
      input,
    );
    stored.push(page);
    // Checked catalogue pages never authorize adjacent documents.
    if (!input.extraUrls && stored.length === 1 && eligible) {
      const source = new URL(url);
      const canSearch = !new URL(target).search && !source.search;
      const archived = canSearch
        ? (
            (await input.search?.(
              url,
              searchTerms(input.question ?? "overview"),
              input.now,
            )) ?? []
          ).filter((candidate) => {
            const page = new URL(candidate);
            return (
              page.origin === source.origin &&
              shareablePolicy(candidate) &&
              compatibleReadingLink(source, page)
            );
          })
        : [];
      const found =
        !canSearch || archived.length >= 2
          ? []
          : ((await input.context?.discover(url)) ?? []);
      const links = new Set([...archived, ...found, ...(html?.links ?? [])]);
      for (const linked of links) {
        if (queue.length === 3) break;
        if (!seen.has(linked)) queue.push(linked);
      }
    }
  }
  const reading: StoredReading = {
    id: randomUUID(),
    ownerUserId: input.ownerKey ?? input.holderId,
    createdAt: observedAt,
    pages: stored,
    prompt: input.prompt,
    findings: singleRegionFindings(stored, input.prompt),
  };
  await input.store.save(reading);
  return { ok: true, reading };
}

export async function extractReadingPage(
  snapshot: FetchedDocumentSnapshot,
  target: string,
  url: string,
  observedAt: string,
  input: {
    context?: ReadingContext;
    question?: LiveQuestion | "overview";
    prompt?: string;
    regions?: ReadonlyMap<string, string>;
    preferRendered?: boolean;
  } = {},
) {
  const html =
    snapshot.httpStatus === 200 &&
    /<(?:html|head|body|main|article|p|div|section|h1)\b/i.test(
      snapshot.rawHtml,
    )
      ? readPublicHtml(snapshot.rawHtml, url)
      : null;
  const direct = html?.body ?? snapshot.extractedText;
  // The HTML reader discards forms, including the text of login screens.
  const blocked =
    html &&
    direct.trim().length < 2000 &&
    assessCaptureQuality(snapshot).quality === "access_restricted";
  const local = blocked
    ? { quality: "access_restricted" as const }
    : assessCaptureQuality({ ...snapshot, extractedText: direct });
  // Read only the final URL validated by the direct reader. A rejected
  // redirect, login challenge or rate limit cannot authorize another fetch.
  const eligible =
    snapshot.httpStatus === 200 && local.quality !== "access_restricted";
  const rendered =
    eligible && !new URL(target).search
      ? await input.context?.extract(url)
      : null;
  const useRendered =
    !!rendered &&
    (input.preferRendered ||
      local.quality !== "complete_capture" ||
      preferRenderedText(
        direct,
        rendered,
        input.question ?? input.context?.question ?? "overview",
        input.prompt,
      ));
  const extractedText = useRendered ? rendered : direct;
  const quality = useRendered ? "complete_capture" : local.quality;
  const normalized = normalizeDocumentText(
    quality === "complete_capture" ? extractedText : "",
  );
  const page: StoredReadingPage = {
    extraction: useRendered ? "context_dev_scrape" : "direct",
    versionId: readingVersion(url, normalized.sha256),
    requestedUrl: target,
    canonicalUrl: url,
    region:
      input.regions?.get(target) ??
      catalogueRegion(url) ??
      catalogueRegion(target),
    language: html?.language,
    title:
      quality === "complete_capture"
        ? titleFrom(normalized.normalizedText, url, html?.title)
        : new URL(url).hostname,
    observedAt,
    quality,
    sha256: normalized.sha256,
    normalizedText: normalized.normalizedText,
  };
  return { page, html, eligible };
}
