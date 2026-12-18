import { ContextDevDiscoveryProvider } from "@/adapters/discovery-context-dev";
import { compatibleReadingLink } from "@/adapters/public-html";
import { resolvePublicDocument } from "@/adapters/public-document";
import type { ContextWebOptions } from "@/adapters/web-context-dev";
import type { PostgresRepository } from "@/db/repository";
import type { DocumentCategory } from "@/domain/discovery";
import { assessCaptureQuality } from "@/domain/capture-quality";
import { publicDomain, validateAndNormalizePublicUrl } from "@/domain/url";
import type { LiveQuestion } from "@/domain/reading-questions";

type Ledger = Pick<
  PostgresRepository,
  "reserveReadingCredits" | "settleWebCredits"
>;
export interface ReadingContext {
  readonly question: LiveQuestion | "overview";
  discover(url: string): Promise<readonly string[]>;
  extract(url: string): Promise<string | null>;
}

// One provider per confirmed reading. Search terms come from the category
// registry, never the visitor's question. Each request owns its reservation.
export function readingContext(input: {
  apiKey: string;
  library?: boolean;
  ledger: Ledger;
  question: LiveQuestion | "overview";
  now: () => Date;
  fetchImpl?: ContextWebOptions["fetchImpl"];
}): ReadingContext {
  let stopped = false;
  const provider = (url: string) =>
    new ContextDevDiscoveryProvider({
      apiKey: input.apiKey,
      fetchImpl: input.fetchImpl,
      timeoutMs: 10000,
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
  async function available(url: string) {
    if (stopped || new URL(url).search) return false;

    await resolvePublicDocument(url, AbortSignal.timeout(4000));
    return true;
  }
  function failure(error: unknown) {
    const denied =
      error instanceof Error &&
      "code" in error &&
      error.code === "BUDGET_EXCEEDED";
    if (denied) stopped = true;
    console.warn(
      denied
        ? "Reading provider budget reached."
        : "Reading provider unavailable. Keeping direct results.",
    );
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
    async discover(url) {
      try {
        if (!(await available(url))) return [];
        const domain = publicDomain(url);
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
        failure(error);
        return [];
      }
    },
    async extract(url) {
      try {
        const canonical = validateAndNormalizePublicUrl(url).canonicalUrl;
        if (!(await available(canonical))) return null;
        const text = await provider(canonical).readMarkdown(canonical);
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
        failure(error);
        return null;
      }
    },
  };
}
