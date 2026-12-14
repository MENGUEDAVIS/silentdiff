import { createHash } from "node:crypto";
import { z } from "zod";
import {
  limitCandidates,
  type DocumentCategory,
  type VerifiedDocumentCandidate,
} from "@/domain/discovery";
import { belongsToDomain, validateAndNormalizePublicUrl } from "@/domain/url";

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
  tos: '"terms of service" OR "terms of use" OR "user agreement" OR "CGU" OR "conditions générales" OR "conditions d’utilisation"',
  privacy:
    '"privacy policy" OR "data protection" OR "privacy notice" OR "politique de confidentialité"',
  pricing: "pricing OR plans OR prices OR premium OR billing",
  api: "API OR developer documentation OR technical docs",
  licenses: "licenses OR legal policies OR acceptable use policy",
  other: "official policy OR public policy",
};

const CATEGORY_PATTERNS: Readonly<Record<DocumentCategory, readonly RegExp[]>> =
  {
    tos: [
      /^terms(?:$|\s+(?:[|·-]|\/))|terms?[-\s_/]*(of[-\s_/]*)?(service|use)|terms?[-\s_]+(?:and|&)[-\s_]+conditions?|\/terms(?:$|[.\s/_-])|user[-\s_/]*agreement|conditions?[-\s_/]*(of[-\s_/]*)?use/i,
      /conditions?[-\s_/]+(?:g[ée]n[ée]rales?|d['’\s_-]utilisation)|(?:^|[^a-z0-9])(?:cgu|cgv|tos|agb)(?:$|[^a-z0-9])/i,
      /nutzungsbedingungen|allgemeine[-\s_]gesch[aä]ftsbedingungen/i,
      /t[ée]rminos[-\s_](?:de[-\s_]uso|y[-\s_]condiciones)|condiciones[-\s_](?:generales|de[-\s_]uso)/i,
      /termos[-\s_](?:de[-\s_](?:uso|servi[cç]o)|e[-\s_]condi[cç][oõ]es)|termini[-\s_]e[-\s_]condizioni|condizioni[-\s_](?:generali|d['’]uso)/i,
      /ketentuan[-\s_](?:penggunaan|layanan)|syarat[-\s_](?:dan|&)[-\s_]ketentuan|利用規約|الشروط والأحكام|شروط الاستخدام/i,
    ],
    privacy: [
      /privacy|data[-\s_/]*(protection|processing)|confidentiality|confidentialité/i,
      /datenschutz|privacidad(?:e)?|kebijakan[-\s_]privasi|個人情報保護方針|プライバシーポリシー|سياسة الخصوصية/i,
    ],
    pricing: [
      /(?:^|[^a-z])(?:pricing|prices?|plans?|premium|billing|subscription|tariffs?|tarifs?|prix|abonnements?)(?:$|[^a-z])/i,
    ],
    api: [/(?:^|[^a-z])(?:api|developers?|documentation|docs)(?:$|[^a-z])/i],
    licenses: [/licen[cs]e|acceptable[-\s_/]*use|legal[-\s_/]*polic/i],
    other: [/policy|policies|legal/i],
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
  readonly partial?: boolean;
}

class DiscoveryUnavailable extends Error {
  constructor(
    message: string,
    readonly creditsUsed = 0,
  ) {
    super(message);
  }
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
    readonly hasExisting?: boolean;
    readonly excluded?: ReadonlySet<string>;
  }): Promise<ContextDevDiscoveryResult> {
    const candidates = new Map<string, VerifiedDocumentCandidate>();
    const found = new Set<DocumentCategory>();
    let creditsUsed = 0;

    const hasResults = () => candidates.size > 0 || params.hasExisting === true;
    let partial = false;
    try {
      for (const category of params.categories) {
        const response = await this.search(
          params.domain,
          category,
          hasResults(),
        );
        creditsUsed += response.creditsUsed;
        for (const result of response.results) {
          const candidate = toCandidate(result, params.domain, category);
          if (candidate && !params.excluded?.has(candidate.officialUrl)) {
            found.add(category);
            candidates.set(candidate.officialUrl, candidate);
          }
        }
      }

      const missing = params.categories.filter(
        (category) => !found.has(category),
      );
      if (missing.length) {
        const response = await this.mapDomain(params.domain, hasResults());
        creditsUsed += response.creditsUsed;
        for (const result of response.results) {
          for (const category of missing) {
            const candidate = toCandidate(result, params.domain, category);
            if (candidate && !params.excluded?.has(candidate.officialUrl))
              candidates.set(candidate.officialUrl, candidate);
          }
        }
      }
    } catch (error) {
      if (!hasResults() || !(error instanceof DiscoveryUnavailable))
        throw error;
      creditsUsed += error.creditsUsed;
      partial = true;
    }

    return {
      candidates: limitCandidates([...candidates.values()]),
      creditsUsed,
      partial,
    };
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
      humanizePath(documentPath(url)) ||
      humanizeDomain(domain);
    const description = parsed.data.metadata?.description ?? "";
    const category = inferCategory(
      `${title} ${documentPath(url)} ${description}`,
    );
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
    optional: boolean,
  ): Promise<{
    readonly results: readonly SearchResult[];
    readonly creditsUsed: number;
  }> {
    const response = await this.request("/web/search", {
      method: "POST",
      optional,
      body: JSON.stringify({
        query: `site:${domain} (${CATEGORY_SEARCH_TERMS[category]})`,
        numResults: 10,
      }),
    });
    const parsed = SearchResponseSchema.safeParse(response.body);
    if (!parsed.success) {
      throw new DiscoveryUnavailable(
        "Context.dev web-search returned an unexpected response.",
        response.creditsUsed,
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

  private async mapDomain(
    domain: string,
    optional: boolean,
  ): Promise<{
    readonly results: readonly SearchResult[];
    readonly creditsUsed: number;
  }> {
    const url = new URL(`${this.baseUrl}/web/urls`);
    url.searchParams.set("domain", domain);
    url.searchParams.set("includeSubdomains", "true");
    url.searchParams.set("maxLinks", "200");
    const response = await this.request(url.toString(), {
      method: "GET",
      optional,
    });
    const parsed = MapResponseSchema.safeParse(response.body);
    if (!parsed.success) {
      throw new DiscoveryUnavailable(
        "Context.dev web-map returned an unexpected response.",
        response.creditsUsed,
      );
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
    init: {
      readonly method: "GET" | "POST";
      readonly body?: string;
      readonly optional?: boolean;
    },
  ): Promise<{ readonly body: unknown; readonly creditsUsed: number }> {
    // Reserve before each independently billed request. Keep the reservation
    // when an interrupted response leaves the cost unknown.
    const settle = await this.options
      .reserveRequest?.()
      .catch((error: unknown) => {
        if (
          init.optional &&
          error instanceof Error &&
          "code" in error &&
          (error.code === "BUDGET_EXCEEDED" || error.code === "RATE_LIMITED")
        )
          throw new DiscoveryUnavailable("Discovery reservation denied.");
        throw error;
      });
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
      ).catch(() => {
        throw new DiscoveryUnavailable("Context.dev could not be reached.");
      });
      if (!response.ok) {
        if (
          response.headers.get("x-credits-used") === "0" ||
          (!response.headers.has("x-credits-used") &&
            (response.status >= 500 ||
              [400, 401, 403, 408, 429].includes(response.status)))
        ) {
          await settle?.(0);
        }
        throw new DiscoveryUnavailable(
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

export function toCandidate(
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
    !belongsToDomain(parsedUrl.hostname, domain) ||
    parsedUrl.protocol !== "https:"
  ) {
    return null;
  }

  const path = documentPath(parsedUrl);
  if (
    verifiedBy !== "provider_verified" &&
    !matchesPublishedDocument(
      requestedCategory,
      parsedUrl,
      domain,
      result.title,
      result.description,
    )
  ) {
    return null;
  }
  const category = requestedCategory;

  const officialUrl = canonicalUrl;
  const title =
    result.title.trim() || humanizePath(path) || humanizeDomain(domain);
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

// Shared discovery results must not contain credentials, analytics or signed
// parameters. Direct, private submissions preserve their full query string.
export function isDocumentPath(
  category: DocumentCategory,
  url: URL,
  domain: string,
): boolean {
  for (const [key, value] of url.searchParams) {
    if (
      !/^(?:document|lang|locale|region|country|hl|page|page_id|p|id)$/i.test(
        key,
      ) ||
      !/^[\p{L}\p{N}_-]{1,80}$/u.test(value)
    )
      return false;
  }
  // A mention of terms in a homepage snippet is not a link to a policy.
  if (category !== "tos" && category !== "privacy") return true;
  if (!/^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/?)?$/i.test(url.pathname)) return true;
  // A publisher may host the policy itself at privacy.example.org/.
  if (
    url.hostname !== domain &&
    belongsToDomain(url.hostname, domain) &&
    matchesDocumentCategory(category, url.hostname.split(".")[0] ?? "")
  )
    return true;
  return ["document", "page", "p", "id", "page_id"].some((key) =>
    url.searchParams.has(key),
  );
}

export function relatedPolicy(category: DocumentCategory) {
  return category === "tos" ? "privacy" : category === "privacy" ? "tos" : null;
}

export function coversTopic(
  topic: DocumentCategory,
  category: DocumentCategory,
  title: string,
) {
  return (
    topic === category ||
    (topic === relatedPolicy(category) && matchesDocumentCategory(topic, title))
  );
}

// A search snippet can include the site's footer on every result.
export function matchesPublishedDocument(
  category: DocumentCategory,
  url: URL,
  domain: string,
  title: string,
  description: string,
) {
  return (
    isDocumentPath(category, url, domain) &&
    (matchesDocumentCategory(category, title) ||
      matchesDocumentCategory(category, documentPath(url)) ||
      (!relatedPolicy(category) &&
        matchesDocumentCategory(category, description)))
  );
}

export function documentPath(url: URL): string {
  const document = url.searchParams.get("document");
  if (url.pathname === "/" && document && /^[a-z0-9_-]{1,80}$/i.test(document))
    return `/${document}`;
  try {
    return decodeURIComponent(url.pathname);
  } catch {
    return url.pathname;
  }
}

export function humanizePath(pathname: string): string {
  const segment = pathname.split("/").filter(Boolean).at(-1) ?? "";
  return segment
    .replace(/[-_]+/g, " ")
    .replace(/(?<![\p{L}\p{N}])\p{L}/gu, (letter) => letter.toUpperCase());
}

function humanizeDomain(domain: string): string {
  const label = domain.split(".")[0] ?? domain;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function matchesDocumentCategory(
  category: DocumentCategory,
  identity: string,
): boolean {
  return CATEGORY_PATTERNS[category].some((pattern) => pattern.test(identity));
}

export function inferCategory(identity: string): DocumentCategory {
  return (
    (Object.keys(CATEGORY_PATTERNS) as DocumentCategory[]).find((key) =>
      matchesDocumentCategory(key, identity),
    ) ?? "other"
  );
}
