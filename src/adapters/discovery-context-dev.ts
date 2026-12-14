import { createHash } from "node:crypto";
import { z } from "zod";
import type {
  DocumentCategory,
  VerifiedDocumentCandidate,
} from "@/domain/discovery";
import { validateAndNormalizePublicUrl } from "@/domain/url";

const SearchResponseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string().optional(),
      url: z.string().url(),
      description: z.string().optional(),
      snippet: z.string().optional(),
    }),
  ),
});

const MapResponseSchema = z.object({
  urls: z.array(
    z.union([
      z.string().url(),
      z.object({
        url: z.string().url(),
        title: z.string().optional(),
        description: z.string().optional(),
      }),
    ]),
  ),
});

const ScrapeResponseSchema = z.object({
  metadata: z
    .object({
      title: z.string().optional(),
      description: z.string().optional(),
      language: z.string().optional(),
    })
    .optional(),
  markdown: z
    .object({
      success: z.boolean().nullable().optional(),
      data: z.string().nullable().optional(),
    })
    .optional(),
});

const CATEGORY_SEARCH_TERMS: Readonly<Record<DocumentCategory, string>> = {
  tos: '"terms of service" OR "terms of use" OR "user agreement"',
  privacy: '"privacy policy" OR "data protection" OR "privacy notice"',
  pricing: "pricing OR plans OR prices OR premium OR billing",
  api: "API OR developer documentation OR technical docs",
  licenses: "licenses OR legal policies OR acceptable use policy",
  other: "official policy OR public policy",
};

const CATEGORY_PATTERNS: Readonly<Record<DocumentCategory, RegExp>> = {
  tos: /terms?[-\s_/]*(of[-\s_/]*)?(service|use)|user[-\s_/]*agreement|conditions?[-\s_/]*(of[-\s_/]*)?use|conditions? (?:générales|d.utilisation)/i,
  privacy:
    /privacy|data[-\s_/]*(protection|processing)|confidentiality|confidentialité/i,
  pricing:
    /(?:^|[^a-z])(?:pricing|prices?|plans?|premium|billing|subscription|tariffs?|tarifs?|prix|abonnements?)(?:$|[^a-z])/i,
  api: /(?:^|[^a-z])(?:api|developers?|documentation|docs)(?:$|[^a-z])/i,
  licenses: /licen[cs]e|acceptable[-\s_/]*use|legal[-\s_/]*polic/i,
  other: /policy|policies|legal/i,
};

export interface ContextDevDiscoveryOptions {
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly reserveRequest?: () => Promise<(credits: number) => Promise<void>>;
  readonly timeoutMs?: number;
}

export interface ContextDevDiscoveryResult {
  readonly candidates: readonly VerifiedDocumentCandidate[];
  readonly creditsUsed: number;
}

export class ContextDevDiscoveryProvider {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: ContextDevDiscoveryOptions) {
    if (!options.apiKey.trim()) {
      throw new Error("Context.dev API key is required for discovery.");
    }
    this.baseUrl = (options.baseUrl ?? "https://api.context.dev/v1").replace(
      /\/+$/,
      "",
    );
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 20_000;
  }

  public async discover(params: {
    readonly domain: string;
    readonly categories: readonly DocumentCategory[];
  }): Promise<ContextDevDiscoveryResult> {
    const candidates = new Map<string, VerifiedDocumentCandidate>();
    let creditsUsed = 0;

    for (const category of params.categories) {
      const response = await this.search(params.domain, category);
      creditsUsed += response.creditsUsed;
      for (const result of response.results) {
        const candidate = toCandidate(result, params.domain, category);
        if (candidate) candidates.set(candidate.officialUrl, candidate);
      }
    }

    if (candidates.size === 0) {
      const response = await this.mapDomain(params.domain);
      creditsUsed += response.creditsUsed;
      for (const result of response.results) {
        for (const category of params.categories) {
          const candidate = toCandidate(result, params.domain, category);
          if (candidate) candidates.set(candidate.officialUrl, candidate);
        }
      }
    }

    return { candidates: [...candidates.values()].slice(0, 6), creditsUsed };
  }

  public async discoverDirect(rawUrl: string): Promise<{
    readonly candidate: VerifiedDocumentCandidate | null;
    readonly creditsUsed: number;
  }> {
    const url = new URL(validateAndNormalizePublicUrl(rawUrl).canonicalUrl);
    const response = await this.request("/web/scrape", {
      method: "POST",
      body: JSON.stringify({
        url: url.toString(),
        formats: { markdown: true },
      }),
    });
    const parsed = ScrapeResponseSchema.safeParse(response.body);
    if (!parsed.success || parsed.data.markdown?.success !== true) {
      throw new Error(
        "Context.dev could not retrieve the submitted document URL.",
      );
    }

    const domain = url.hostname.replace(/^www\./, "");
    const title =
      parsed.data.metadata?.title ||
      humanizePath(url.pathname) ||
      humanizeDomain(domain);
    const description = parsed.data.metadata?.description ?? "";
    const category = inferCategory(`${title} ${url.pathname} ${description}`);
    return {
      candidate: toCandidate(
        { url: url.toString(), title, description },
        domain,
        category,
        "provider_verified",
      ),
      creditsUsed: response.creditsUsed,
    };
  }

  private async search(
    domain: string,
    category: DocumentCategory,
  ): Promise<{
    readonly results: readonly SearchResult[];
    readonly creditsUsed: number;
  }> {
    const response = await this.request("/web/search", {
      method: "POST",
      body: JSON.stringify({
        query: `site:${domain} (${CATEGORY_SEARCH_TERMS[category]})`,
        numResults: 10,
      }),
    });
    const parsed = SearchResponseSchema.safeParse(response.body);
    if (!parsed.success) {
      throw new Error(
        "Context.dev web-search returned an unexpected response.",
      );
    }
    return {
      results: parsed.data.results.map((result) => ({
        url: result.url,
        title: result.title ?? "",
        description: result.description ?? result.snippet ?? "",
      })),
      creditsUsed: response.creditsUsed,
    };
  }

  private async mapDomain(domain: string): Promise<{
    readonly results: readonly SearchResult[];
    readonly creditsUsed: number;
  }> {
    const url = new URL(`${this.baseUrl}/web/urls`);
    url.searchParams.set("domain", domain);
    url.searchParams.set("includeSubdomains", "true");
    url.searchParams.set("maxLinks", "200");
    const response = await this.request(url.toString(), { method: "GET" });
    const parsed = MapResponseSchema.safeParse(response.body);
    if (!parsed.success) {
      throw new Error("Context.dev web-map returned an unexpected response.");
    }
    return {
      results: parsed.data.urls.map((entry) =>
        typeof entry === "string"
          ? { url: entry, title: "", description: "" }
          : {
              url: entry.url,
              title: entry.title ?? "",
              description: entry.description ?? "",
            },
      ),
      creditsUsed: response.creditsUsed,
    };
  }

  private async request(
    pathOrUrl: string,
    init: { readonly method: "GET" | "POST"; readonly body?: string },
  ): Promise<{ readonly body: unknown; readonly creditsUsed: number }> {
    // Reserve before each independently billed request. Keep the reservation
    // when an interrupted response leaves the cost unknown.
    const settle = await this.options.reserveRequest?.();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(
        pathOrUrl.startsWith("https://")
          ? pathOrUrl
          : `${this.baseUrl}${pathOrUrl}`,
        {
          method: init.method,
          redirect: "error",
          headers: {
            Authorization: `Bearer ${this.options.apiKey}`,
            Accept: "application/json",
            ...(init.body ? { "Content-Type": "application/json" } : {}),
          },
          body: init.body,
          signal: controller.signal,
        },
      );
      if (!response.ok) {
        if (
          response.headers.get("x-credits-used") === "0" ||
          (!response.headers.has("x-credits-used") &&
            (response.status >= 500 ||
              [400, 401, 403, 408, 429].includes(response.status)))
        ) {
          await settle?.(0);
        }
        throw new Error(
          `Context.dev discovery failed with HTTP ${response.status}.`,
        );
      }
      const responseBody = (await response.json()) as unknown;
      const metadataCredits =
        typeof responseBody === "object" &&
        responseBody !== null &&
        "key_metadata" in responseBody &&
        typeof responseBody.key_metadata === "object" &&
        responseBody.key_metadata !== null &&
        "credits_consumed" in responseBody.key_metadata
          ? responseBody.key_metadata.credits_consumed
          : null;
      const headerCredits = response.headers.get("x-credits-used");
      const creditsUsed =
        headerCredits === null
          ? metadataCredits
          : /^\d+$/.test(headerCredits)
            ? Number(headerCredits)
            : null;
      if (
        typeof creditsUsed !== "number" ||
        !Number.isSafeInteger(creditsUsed) ||
        creditsUsed < 0 ||
        (metadataCredits !== null && creditsUsed !== metadataCredits)
      ) {
        throw new Error(
          "Context.dev discovery usage metadata is unavailable or invalid.",
        );
      }
      await settle?.(creditsUsed);
      return { body: responseBody, creditsUsed };
    } finally {
      clearTimeout(timer);
    }
  }
}

interface SearchResult {
  readonly url: string;
  readonly title: string;
  readonly description: string;
}

function toCandidate(
  result: SearchResult,
  domain: string,
  requestedCategory: DocumentCategory,
  verifiedBy: VerifiedDocumentCandidate["verifiedBy"] = "provider_discovered",
): VerifiedDocumentCandidate | null {
  let parsedUrl: URL;
  let canonicalUrl: string;
  try {
    const normalized = validateAndNormalizePublicUrl(result.url);
    parsedUrl = new URL(normalized.canonicalUrl);
    canonicalUrl = normalized.canonicalUrl;
  } catch {
    return null;
  }
  if (
    (parsedUrl.hostname !== domain &&
      !parsedUrl.hostname.endsWith(`.${domain}`)) ||
    parsedUrl.protocol !== "https:"
  ) {
    return null;
  }

  const identity = `${result.title} ${parsedUrl.pathname} ${result.description}`;
  if (
    verifiedBy !== "provider_verified" &&
    !matchesDocumentCategory(requestedCategory, identity)
  ) {
    return null;
  }
  const category = requestedCategory;

  const officialUrl = canonicalUrl;
  const title =
    result.title.trim() ||
    humanizePath(parsedUrl.pathname) ||
    humanizeDomain(domain);
  return {
    id: `discovered-${createHash("sha256").update(officialUrl).digest("hex")}`,
    title: title.slice(0, 160),
    category,
    officialUrl,
    description: result.description.trim().slice(0, 500),
    locale: "en",
    region: "Global",
    alreadyMonitored: false,
    verifiedBy,
  };
}

function humanizePath(pathname: string): string {
  const segment = pathname.split("/").filter(Boolean).at(-1) ?? "";
  return segment
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function humanizeDomain(domain: string): string {
  const label = domain.split(".")[0] ?? domain;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function matchesDocumentCategory(
  category: DocumentCategory,
  identity: string,
): boolean {
  return CATEGORY_PATTERNS[category].test(identity);
}

function inferCategory(identity: string): DocumentCategory {
  return (
    (Object.keys(CATEGORY_PATTERNS) as DocumentCategory[]).find((key) =>
      CATEGORY_PATTERNS[key].test(identity),
    ) ?? "other"
  );
}
