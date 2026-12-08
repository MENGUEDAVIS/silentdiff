import { createHash, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { pathToFileURL } from "node:url";
import type { ChangeExplainer } from "@/adapters/ai-explainer";
import {
  IdempotentEmailDispatcher,
  type EmailProvider,
} from "@/adapters/email";
import {
  InMemoryBaselineStore,
  createEmailProviderFromConfig,
  createExplainerFromConfig,
  processObservedDocumentCapture,
  type BaselineStore,
  type SubscriberDirectory,
} from "@/application/change-pipeline";
import {
  getAdminSettings,
  listSharedSources,
} from "@/application/runtime-state";
import { loadConfig } from "@/config";
import type { CaptureProvenance } from "@/domain/capture-quality";
import {
  MS_PER_DAY,
  transitionSubscription,
  type SubscriptionStatus,
} from "@/domain/subscription";
import {
  UnsafeUrlError,
  isBlockedIpAddress,
  validateAndNormalizePublicUrl,
} from "@/domain/url";

export interface ScheduledMonitorSource {
  readonly sourceId: string;
  readonly companyName: string;
  readonly documentTitle: string;
  readonly sourceUrl: string;
  readonly status: "active" | "paused";
  readonly checkFrequency: "daily" | "weekly";
  readonly lastCheckedAtIso: string | null;
  readonly expectedMarkers?: readonly string[];
}

export interface ExpirableSubscriptionRecord {
  readonly id: string;
  status: SubscriptionStatus | "paused";
  readonly expiresAtIso: string;
}

export interface FetchedDocumentSnapshot {
  readonly httpStatus: number | null;
  readonly rawHtml: string;
  readonly extractedText: string;
  readonly provenance: CaptureProvenance;
  readonly javascriptRendered?: boolean;
}

export interface RunScheduledMonitorCycleDeps {
  readonly nowUtc?: Date;
  readonly killSwitchActive?: boolean;
  readonly listSources?: () =>
    | Promise<readonly ScheduledMonitorSource[]>
    | readonly ScheduledMonitorSource[];
  readonly expirePastDueSubscriptions?: (
    nowUtc: Date,
  ) => Promise<number> | number;
  readonly fetchSourceSnapshot?: (
    source: ScheduledMonitorSource,
  ) => Promise<FetchedDocumentSnapshot>;
  readonly baselineStore?: BaselineStore;
  readonly subscriberDirectory?: SubscriberDirectory;
  readonly explainer?: ChangeExplainer | null;
  readonly emailDispatcher?: IdempotentEmailDispatcher;
  readonly emailProvider?: EmailProvider;
  readonly appBaseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly resolveHost?: ResolveHostAddresses;
}

export interface ScheduledMonitorCycleSummary {
  readonly ranAtIso: string;
  readonly checked: number;
  readonly changesDetected: number;
  readonly preservedBaselines: number;
  readonly initializedBaselines: number;
  readonly unchanged: number;
  readonly expiredSubscriptions: number;
  readonly skippedByKillSwitch: boolean;
  readonly errors: readonly {
    readonly sourceId: string;
    readonly message: string;
  }[];
}

const MAX_REDIRECTS = 3;
const DEFAULT_FETCH_TIMEOUT_MS = 15_000;

function parseTimestampMs(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Support both ISO-8601 and runtime-state format "YYYY-MM-DD HH:mm UTC"
  const normalized = trimmed.endsWith(" UTC")
    ? `${trimmed.slice(0, -4).replace(" ", "T")}:00Z`
    : trimmed;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Determines whether an active shared source is due for a scheduled check.
 */
export function isSourceDueForCheck(
  source: ScheduledMonitorSource,
  nowUtc: Date,
): boolean {
  if (source.status !== "active") {
    return false;
  }
  const lastCheckedMs = parseTimestampMs(source.lastCheckedAtIso);
  if (lastCheckedMs === null) {
    return true;
  }
  const intervalMs =
    source.checkFrequency === "weekly" ? 7 * MS_PER_DAY : MS_PER_DAY;
  return nowUtc.getTime() - lastCheckedMs >= intervalMs;
}

/**
 * Expires all active or expiring subscriptions whose expiry timestamp is at or before `nowUtc`.
 */
export function expirePastDueSubscriptionsList(
  subscriptions: readonly ExpirableSubscriptionRecord[],
  nowUtc: Date,
): number {
  let expiredCount = 0;
  for (const sub of subscriptions) {
    if (sub.status !== "active" && sub.status !== "expiring") {
      continue;
    }
    const expiresMs = parseTimestampMs(sub.expiresAtIso);
    if (expiresMs !== null && expiresMs <= nowUtc.getTime()) {
      sub.status = transitionSubscription(sub.status, "EXPIRE_TERM");
      expiredCount += 1;
    }
  }
  return expiredCount;
}

/**
 * Conservative HTML-to-text extractor for raw HTTP captures.
 */
export function extractPlainTextFromHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<\/(p|div|li|tr|h1|h2|h3|h4|h5|h6|section|article|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type ResolveHostAddresses = (
  hostname: string,
) => Promise<readonly string[]>;

async function resolveHostAddressesWithSystemDns(
  hostname: string,
): Promise<readonly string[]> {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
}

/**
 * Rejects a validated URL whose hostname resolves to any blocked address, so a
 * public-looking domain cannot point the fetcher at loopback, private, or
 * metadata endpoints. IP literals were already checked by the URL validator.
 */
async function assertHostResolvesPublicly(
  canonicalUrl: string,
  resolveHost: ResolveHostAddresses,
): Promise<void> {
  const hostname = new URL(canonicalUrl).hostname.replace(/^\[|\]$/g, "");
  if (isIP(hostname) !== 0) return;

  const addresses = await resolveHost(hostname);
  if (addresses.length === 0) {
    throw new UnsafeUrlError(
      "URL_UNRESOLVABLE_HOST",
      `Host ${hostname} did not resolve to any address.`,
    );
  }
  const blocked = addresses.find((address) => isBlockedIpAddress(address));
  if (blocked !== undefined) {
    throw new UnsafeUrlError(
      "URL_RESOLVES_TO_BLOCKED_IP",
      `Host ${hostname} resolves to ${blocked}, which is blocked by SSRF policy.`,
    );
  }
}

/**
 * Fetches a public document URL with strict SSRF validation, including DNS
 * resolution, on the initial URL and every HTTP redirect hop.
 */
export async function fetchPublicDocumentSafely(
  rawUrl: string,
  options: {
    readonly fetchImpl?: typeof fetch;
    readonly timeoutMs?: number;
    readonly resolveHost?: ResolveHostAddresses;
  } = {},
): Promise<FetchedDocumentSnapshot> {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const resolveHost = options.resolveHost ?? resolveHostAddressesWithSystemDns;
  let currentUrl = validateAndNormalizePublicUrl(rawUrl).canonicalUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      await assertHostResolvesPublicly(currentUrl, resolveHost);
      const response = await fetchFn(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent": "SilentDiffMonitor/1.0 (+https://silentdiff.example)",
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
        },
        signal: controller.signal,
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get("location")
      ) {
        if (hop === MAX_REDIRECTS) {
          return {
            httpStatus: null,
            rawHtml: "",
            extractedText: "",
            provenance: "live_raw_html",
            javascriptRendered: false,
          };
        }
        const location = response.headers.get("location") ?? "";
        const resolved = new URL(location, currentUrl).toString();
        currentUrl = validateAndNormalizePublicUrl(resolved).canonicalUrl;
        continue;
      }

      const rawHtml = await response.text();
      const extractedText = extractPlainTextFromHtml(rawHtml);
      return {
        httpStatus: response.status,
        rawHtml,
        extractedText,
        provenance: "live_raw_html",
        javascriptRendered: false,
      };
    } catch (err) {
      if (err instanceof UnsafeUrlError) {
        throw err;
      }
      return {
        httpStatus: null,
        rawHtml: "",
        extractedText: "",
        provenance: "live_raw_html",
        javascriptRendered: false,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    httpStatus: null,
    rawHtml: "",
    extractedText: "",
    provenance: "live_raw_html",
    javascriptRendered: false,
  };
}

function defaultListSources(): readonly ScheduledMonitorSource[] {
  return listSharedSources().map((source) => ({
    sourceId: source.id,
    companyName: source.companyName,
    documentTitle: source.documentTitle,
    sourceUrl: source.sourceUrl,
    status: source.status,
    checkFrequency: source.checkFrequency,
    lastCheckedAtIso: source.lastCheckedAt,
  }));
}

/**
 * Executes a single scheduled monitoring cycle:
 * - Immediately aborts (0 fetches) when `killSwitchActive` is true.
 * - Expires past-due subscriptions cleanly.
 * - Checks due active shared sources through `processObservedDocumentCapture`.
 */
export async function runScheduledMonitorCycle(
  deps: RunScheduledMonitorCycleDeps = {},
): Promise<ScheduledMonitorCycleSummary> {
  const nowUtc = deps.nowUtc ?? new Date();
  const ranAtIso = nowUtc.toISOString();

  const killSwitchActive =
    deps.killSwitchActive ?? getAdminSettings().killSwitchActive;

  if (killSwitchActive) {
    return {
      ranAtIso,
      checked: 0,
      changesDetected: 0,
      preservedBaselines: 0,
      initializedBaselines: 0,
      unchanged: 0,
      expiredSubscriptions: 0,
      skippedByKillSwitch: true,
      errors: [],
    };
  }

  const expiredSubscriptions = deps.expirePastDueSubscriptions
    ? await deps.expirePastDueSubscriptions(nowUtc)
    : 0;

  const sources = deps.listSources
    ? await deps.listSources()
    : defaultListSources();
  const dueSources = sources.filter((source) =>
    isSourceDueForCheck(source, nowUtc),
  );

  const baselineStore = deps.baselineStore ?? new InMemoryBaselineStore();
  let checked = 0;
  let changesDetected = 0;
  let preservedBaselines = 0;
  let initializedBaselines = 0;
  let unchanged = 0;
  const errors: { readonly sourceId: string; readonly message: string }[] = [];

  for (const source of dueSources) {
    try {
      const snapshot = deps.fetchSourceSnapshot
        ? await deps.fetchSourceSnapshot(source)
        : await fetchPublicDocumentSafely(source.sourceUrl, {
            fetchImpl: deps.fetchImpl,
            timeoutMs: deps.timeoutMs,
            resolveHost: deps.resolveHost,
          });

      const outcome = await processObservedDocumentCapture({
        source: {
          sourceId: source.sourceId,
          companyName: source.companyName,
          documentTitle: source.documentTitle,
          sourceUrl: source.sourceUrl,
          expectedMarkers: source.expectedMarkers,
        },
        capturedAtIso: ranAtIso,
        httpStatus: snapshot.httpStatus,
        rawHtml: snapshot.rawHtml,
        extractedText: snapshot.extractedText,
        provenance: snapshot.provenance,
        extractionConfig: {
          javascriptRendered: snapshot.javascriptRendered ?? false,
          browserActionsUsed: false,
        },
        appBaseUrl: deps.appBaseUrl,
        baselineStore,
        subscriberDirectory: deps.subscriberDirectory,
        explainer: deps.explainer,
        emailDispatcher: deps.emailDispatcher,
        emailProvider: deps.emailProvider,
        nowUtc,
      });

      checked += 1;
      if (outcome.status === "change_detected") {
        changesDetected += 1;
      } else if (outcome.status === "preserved_baseline") {
        preservedBaselines += 1;
      } else if (outcome.status === "initialized_baseline") {
        initializedBaselines += 1;
      } else if (outcome.status === "no_change") {
        unchanged += 1;
      }
    } catch (err) {
      errors.push({
        sourceId: source.sourceId,
        message: err instanceof Error ? err.message : "Unknown monitor error",
      });
    }
  }

  return {
    ranAtIso,
    checked,
    changesDetected,
    preservedBaselines,
    initializedBaselines,
    unchanged,
    expiredSubscriptions,
    skippedByKillSwitch: false,
    errors,
  };
}

/**
 * Constant-time `Authorization: Bearer <secret>` verifier.
 * Hashes both values with SHA-256 before `timingSafeEqual` so secret length is not leaked.
 */
export function verifyConstantTimeBearerSecret(
  authorizationHeader: string | null,
  expectedSecret: string,
): boolean {
  if (!expectedSecret || !authorizationHeader) {
    return false;
  }
  const prefix = "Bearer ";
  if (!authorizationHeader.startsWith(prefix)) {
    return false;
  }
  const provided = authorizationHeader.slice(prefix.length);
  if (!provided) {
    return false;
  }
  const expectedDigest = createHash("sha256")
    .update(expectedSecret, "utf8")
    .digest();
  const providedDigest = createHash("sha256")
    .update(provided, "utf8")
    .digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export interface CronRunMonitorsHandlerDeps {
  readonly cronSecret: string;
  readonly runCycle?: () => Promise<ScheduledMonitorCycleSummary>;
}

export interface CronRunMonitorsResponse {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

/**
 * Protected cron trigger handler for `POST /api/cron/run-monitors`.
 */
export function createCronRunMonitorsHandler(
  deps: CronRunMonitorsHandlerDeps,
): (request: Request) => Promise<CronRunMonitorsResponse> {
  return async function handleCronRunMonitors(
    request: Request,
  ): Promise<CronRunMonitorsResponse> {
    const authHeader = request.headers.get("authorization");
    if (!verifyConstantTimeBearerSecret(authHeader, deps.cronSecret)) {
      return {
        status: 401,
        body: { ok: false, error: "UNAUTHORIZED" },
      };
    }

    const summary = deps.runCycle
      ? await deps.runCycle()
      : await runScheduledMonitorCycle();

    return {
      status: 200,
      body: { ok: true, summary },
    };
  };
}

// ---------------------------------------------------------------------------
// Standalone CLI entrypoint (`--once` or `--interval-ms=<ms>`)
// ---------------------------------------------------------------------------

export function parseWorkerCliArgs(argv: readonly string[]): {
  readonly mode: "once" | "interval";
  readonly intervalMs: number;
} {
  let intervalMs = 0;
  let once = false;

  for (const arg of argv) {
    if (arg === "--once") {
      once = true;
    } else if (arg.startsWith("--interval-ms=")) {
      const raw = Number(arg.slice("--interval-ms=".length));
      if (!Number.isFinite(raw) || raw < 1000) {
        throw new Error(
          `Invalid --interval-ms value: ${arg}. Must be an integer >= 1000.`,
        );
      }
      intervalMs = Math.floor(raw);
    }
  }

  if (once || intervalMs === 0) {
    return { mode: "once", intervalMs: 0 };
  }
  return { mode: "interval", intervalMs };
}

async function runCli(): Promise<void> {
  const config = loadConfig();
  const parsed = parseWorkerCliArgs(process.argv.slice(2));
  const baselineStore = new InMemoryBaselineStore();
  const emailProvider = createEmailProviderFromConfig(config);
  const emailDispatcher = new IdempotentEmailDispatcher(emailProvider);
  const explainer = createExplainerFromConfig(config);

  const executeCycle = async (): Promise<void> => {
    const summary = await runScheduledMonitorCycle({
      baselineStore,
      emailProvider,
      emailDispatcher,
      explainer,
      appBaseUrl: config.appBaseUrl,
    });
    process.stdout.write(`${JSON.stringify(summary)}\n`);
  };

  await executeCycle();

  if (parsed.mode === "interval") {
    const timer = setInterval(() => {
      void executeCycle();
    }, parsed.intervalMs);

    const shutdown = () => {
      clearInterval(timer);
      process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  }
}

function isDirectCliExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
}

if (isDirectCliExecution()) {
  void runCli().catch((err: unknown) => {
    process.stderr.write(
      `${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  });
}
