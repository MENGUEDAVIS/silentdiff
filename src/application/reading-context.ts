import { locateRegulation, type Regulation } from "@/domain/cemac";
import { catalogueRegion } from "./before-you-agree";
import {
  researchTopics,
  legalResearchTopic,
  documentRank,
  distinctArticles,
  mappedHelpHost,
  researchLink,
  type ResearchTopic,
} from "@/domain/reading-research";
import { ContextWebUnavailable } from "@/adapters/web-context-dev";
import { ContextDevDiscoveryProvider } from "@/adapters/discovery-context-dev";
import { compatibleReadingLink } from "@/adapters/public-html";
import { resolvePublicDocument } from "@/adapters/public-document";
import type { ContextWebOptions } from "@/adapters/web-context-dev";
import type { PostgresRepository } from "@/db/repository";
import type { DocumentCategory } from "@/domain/discovery";
import { assessCaptureQuality } from "@/domain/capture-quality";
import {
  UnsafeUrlError,
  publicDomain,
  validateAndNormalizePublicUrl,
} from "@/domain/url";
import type { LiveQuestion } from "@/domain/reading-questions";

export function permittedReadingUrl(url: string) {
  return !new URL(url).search || !!catalogueRegion(url);
}

type Ledger = Pick<
  PostgresRepository,
  "reserveReadingCredits" | "settleWebCredits"
>;
export interface ReadingContext {
  readonly question: LiveQuestion | "overview";
  discover(url: string, topic?: ResearchTopic): Promise<readonly string[]>;
  extract(url: string): Promise<string | null>;
}

// One provider per confirmed reading. Search terms come from the category
// registry, never the visitor's question. Each request owns its reservation.
type Settings = {
  onUnavailable?: () => void;
  apiKey: string;
  library?: boolean;
  onExtract?: () => void;
  ledger: Ledger;
  maps?: PostgresRepository["researchMaps"];
  question: LiveQuestion | "overview";
  now: () => Date;
  fetchImpl?: ContextWebOptions["fetchImpl"];
};
function readingProvider(input: Settings) {
  return (url: string, timeoutMs = 10000) =>
    new ContextDevDiscoveryProvider({
      apiKey: input.apiKey,
      fetchImpl: input.fetchImpl,
      timeoutMs,
      reserveRequest: async () => {
        const ledger = input.ledger;
        const { reservationId } = await ledger.reserveReadingCredits(
          publicDomain(url),
          input.now(),
          input.library ? url : undefined,
        );
        return (used) => ledger.settleWebCredits(reservationId, used);
      },
    });
}
export async function refreshResearchMap(
  input: Settings & { maps: PostgresRepository["researchMaps"] },
  domain: string,
  host: string,
) {
  const url = "https://" + host + "/";
  await input.maps.load(
    domain,
    host,
    input.now(),
    async () => {
      await resolvePublicDocument(url, AbortSignal.timeout(4000));
      return readingProvider(input)(url, 45000).researchMap(host);
    },
    true,
  );
}
export function discoveryBlocked(error: unknown) {
  return (
    (error instanceof Error &&
      "code" in error &&
      ["BUDGET_EXCEEDED", "KILL_SWITCH_ACTIVE", "RATE_LIMITED"].includes(
        String(error.code),
      )) ||
    (error instanceof ContextWebUnavailable &&
      [401, 402, 403, 429].includes(error.status ?? 0))
  );
}
// Only fixed labels reach logs. Network error messages can contain private URLs.
function interruptionReason(error: unknown) {
  if (error instanceof UnsafeUrlError) return "url_rejected";
  if (error instanceof ContextWebUnavailable)
    return error.status
      ? `context_http_${error.status}`
      : "context_unavailable";
  if (!(error instanceof Error)) return "unknown";
  if (error.name === "TimeoutError" || error.name === "AbortError")
    return "timeout";
  if ("code" in error) {
    switch (error.code) {
      case "ENOTFOUND":
      case "EAI_AGAIN":
      case "EAI_FAIL":
        return "dns";
      case "BUDGET_EXCEEDED":
      case "KILL_SWITCH_ACTIVE":
      case "RATE_LIMITED":
        return error.code;
    }
  }
  return "unknown";
}
export function readingContext(input: Settings) {
  let stopped = false;
  const provider = readingProvider(input);
  function map(domain: string, host: string) {
    const load = () =>
      provider(
        "https://" + host + "/",
        host === domain ? 45000 : 10000,
      ).researchMap(host);
    return input.maps
      ? input.maps.load(domain, host, input.now(), load)
      : load();
  }
  async function available(url: string) {
    if (stopped || !permittedReadingUrl(url)) return false;

    await resolvePublicDocument(url, AbortSignal.timeout(4000));
    return true;
  }
  function failure(
    error: unknown,
    operation: "service" | "links" | "discover" | "extract",
  ) {
    input.onUnavailable?.();
    if (discoveryBlocked(error)) stopped = true;
    console.warn("Reading interrupted", {
      operation,
      reason: interruptionReason(error),
    });
  }
  const category: DocumentCategory =
    input.question === "price"
      ? "pricing"
      : ["refund", "renewal", "close-account", "content-rights"].includes(
            input.question,
          )
        ? "tos"
        : "privacy";
  return {
    question: input.question,
    async findService(name: string) {
      if (stopped) return [];
      try {
        return await provider("https://api.context.dev/").findService(name);
      } catch (error) {
        failure(error, "service");
        return [];
      }
    },
    async links(url: string, topic?: ResearchTopic) {
      try {
        if (!(await available(url))) return [];
        const domain = publicDomain(url);
        return topic
          ? await provider(url).research(domain, topic)
          : await map(domain, domain);
      } catch (error) {
        failure(error, "links");
        return [];
      }
    },
    async discover(url: string, topic?: ResearchTopic) {
      try {
        if (!(await available(url))) return [];
        const domain = publicDomain(url);
        if (topic) {
          const source = new URL(url);
          const client = provider(url);
          const ranked = new Map<string, number>();
          const add = (rows: readonly { url: string; title: string }[]) => {
            for (const { url: raw, title } of rows) {
              const link = researchLink(source, raw, legalResearchTopic(topic));
              if (!link) continue;
              const target = new URL(link);
              if (!compatibleReadingLink(source, target)) continue;
              const score = legalResearchTopic(topic)
                ? documentRank(topic, target, title)
                : Number(
                    researchTopics[topic][1].test(
                      title + " " + target.pathname,
                    ),
                  );
              if (score > (ranked.get(link) ?? 0)) ranked.set(link, score);
            }
          };
          const specific = () =>
            [...ranked.values()].some((score) => score >= 4);
          if (legalResearchTopic(topic)) {
            try {
              // Cold domain maps can take longer than individual article reads.
              const rows = await map(domain, domain);
              add(rows);
              const host = mappedHelpHost(domain, rows);
              if (
                !specific() &&
                host &&
                (await available("https://" + host + "/"))
              )
                add(await map(domain, host));
            } catch (error) {
              failure(error, "discover");
              if (!(error instanceof ContextWebUnavailable) || stopped)
                return [];
            }
          }
          if (!specific()) {
            try {
              add(await client.research(domain, topic));
            } catch (error) {
              failure(error, "discover");
              if (stopped) return [];
            }
          }
          return distinctArticles(
            [...ranked].sort((a, b) => b[1] - a[1]).map(([link]) => link),
          );
        }
        const { candidates } = await provider(url).discover({
          domain,
          categories: [category],
          excluded: new Set([url]),
        });
        const source = new URL(url);
        const found = candidates.filter((candidate) => {
          const target = new URL(candidate.officialUrl);
          return !target.search && compatibleReadingLink(source, target);
        });
        // Keep a supplemental notice alongside the main policy when available.
        const supplemental = found.find(
          (c, index) =>
            index > 0 &&
            /regional|supplement|country|jurisdiction|addendum|specific/iu.test(
              c.officialUrl,
            ),
        );
        return found[0]
          ? [
              found[0].officialUrl,
              ...(supplemental ? [supplemental.officialUrl] : []),
            ]
          : [];
      } catch (error) {
        failure(error, "discover");
        return [];
      }
    },
    async extract(
      url: string,
      confirmDestination?: (target: string) => Promise<boolean>,
      onLink?: (href: string, label: string) => void,
    ) {
      try {
        const canonical = validateAndNormalizePublicUrl(url).canonicalUrl;
        if (!(await available(canonical))) return null;
        input.onExtract?.();
        const text = await provider(canonical, 25000).readMarkdown(
          canonical,
          false,
          confirmDestination
            ? async (target) =>
                (await confirmDestination(target)) && (await available(target))
            : undefined,
          onLink,
        );
        if (
          !text ||
          assessCaptureQuality({
            httpStatus: 200,
            rawHtml: "",
            extractedText: text,
            provenance: "context_dev_scrape",
          }).quality !== "complete_capture"
        )
          return null;
        return text;
      } catch (error) {
        failure(error, "extract");
        return null;
      }
    },
  };
}

// Separate from provider contracts. Only an operator can start this review.
export async function reviewRegulation(input: Settings, ref: Regulation) {
  const provider = readingProvider(input);
  return locateRegulation(
    ref,
    async (url) => {
      await resolvePublicDocument(url, AbortSignal.timeout(4000));
      try {
        return await provider(url, 45000).readMarkdown(url, true);
      } catch (error) {
        if (error instanceof ContextWebUnavailable && error.status === 404)
          return null;
        throw error;
      }
    },
    async (terms) =>
      provider("https://api.context.dev/").regulationLinks(terms),
  );
}
