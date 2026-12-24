import { exactArea } from "@/domain/reading-scope";
import { paymentPublishers, mobileMoneySources } from "@/data/mobile-money";
import { WHATSAPP_AI_HELP } from "@/domain/reading-privacy";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import {
  cataloguePublisher,
  matchPublishers,
  POPULAR_SOURCES,
} from "@/data/popular-sources";
import { documentLink, type DocumentCategory } from "@/domain/discovery";
import { UnsafeUrlError, validateAndNormalizePublicUrl } from "@/domain/url";
import type { Locale } from "@/i18n/messages";

export interface ReadingChoice {
  readonly name: string;
  readonly slug: string;
  readonly domain: string;
  readonly relatedSlug?: string;
  readonly document?: string;
}

export type ReadingQuery =
  | { readonly kind: "empty" }
  | { readonly kind: "choices"; readonly choices: readonly ReadingChoice[] }
  | { readonly kind: "unknown_name" }
  | { readonly kind: "unknown_url" };

const ATELIER: ReadingChoice = {
  name: "Atelier Lumen",
  slug: "atelier-lumen",
  domain: "atelier-lumen.example",
};

export interface KnownDocument {
  readonly title: string;
  readonly url: string;
  readonly reference: string;
  readonly category: DocumentCategory;
  readonly region: string;
  readonly locale: string;
  readonly paused?: boolean;
}

interface Publisher extends ReadingChoice {
  readonly documents: readonly KnownDocument[];
}

// Only URLs that ship with the public catalogue get a shareable reference.
// Discovery results, submitted links and database identifiers never enter this index.
function readingCatalogue() {
  const publishers = new Map<string, Publisher>();
  const byUrl = new Map<string, ReadingChoice[]>();
  function add(choice: ReadingChoice, page: Omit<KnownDocument, "reference">) {
    const current = publishers.get(choice.domain);
    const { canonicalUrl, configFingerprint } = validateAndNormalizePublicUrl(
      page.url,
    );
    if (current?.documents.some((doc) => doc.url === canonicalUrl)) return;
    const doc = { ...page, url: canonicalUrl, reference: configFingerprint };
    publishers.set(choice.domain, {
      ...choice,
      documents: [...(current?.documents ?? []), doc],
    });
    byUrl.set(canonicalUrl, [
      ...(byUrl.get(canonicalUrl) ?? []),
      { ...choice, document: doc.reference },
    ]);
  }
  for (const company of PUBLIC_CATALOGUE_COMPANIES) {
    const { name, domain, slug } = company;
    for (const doc of company.documents) {
      add(
        { name, domain, slug },
        {
          title: doc.title,
          url: doc.officialUrl,
          category: doc.category,
          region: doc.region,
          locale: doc.locale,
        },
      );
    }
  }
  for (const page of POPULAR_SOURCES) {
    const {
      domain,
      companyName,
      documentTitle,
      sourceUrl,
      category,
      region,
      locale,
    } = page;
    const company = publishers.get(domain);
    add(
      {
        name: company?.name ?? companyName,
        domain,
        slug: company?.slug ?? domain,
      },
      { title: documentTitle, url: sourceUrl, category, region, locale },
    );
  }
  // A reading shortcut does not enroll the company in the monitor import.
  for (const { name, domain, slug, documents } of paymentPublishers) {
    for (const doc of documents)
      add(
        { name, domain, slug },
        {
          ...doc,
          category:
            doc.url.endsWith(".pdf") || doc.url === mobileMoneySources.momo
              ? "tos"
              : "other",
          region: "CM",
        },
      );
  }
  const orange = publishers.get("orange.cm");
  if (orange)
    add(orange, {
      url: mobileMoneySources.maxIt,
      category: "privacy",
      title: "Max it · Données personnelles",
      region: "CM",
      locale: "fr",
    });
  const salesforce = {
    name: "Salesforce",
    domain: "salesforce.com",
    slug: "salesforce",
  };
  for (const locale of ["fr", "en"]) {
    const fr = locale === "fr";
    const origin = "https://www.salesforce.com/" + (fr ? "fr/" : "");
    add(salesforce, {
      url: origin + "company/legal/privacy/",
      title: fr
        ? "Confidentialité et données des clients"
        : "Privacy and customer data",
      category: "privacy",
      region: "Global",
      locale,
    });
    add(salesforce, {
      url: origin + "sales/pricing/",
      title: fr ? "Tarifs de Sales Cloud" : "Sales Cloud pricing",
      category: "pricing",
      region: fr ? "FR" : "US",
      locale,
    });
  }
  const whatsapp = publishers.get("whatsapp.com");
  if (whatsapp)
    add(whatsapp, {
      title: "Meta AI · WhatsApp",
      url: WHATSAPP_AI_HELP,
      category: "privacy",
      region: "Global",
      locale: "",
    });
  return { publishers, byUrl };
}

const { publishers, byUrl } = readingCatalogue();

export function catalogueRegion(url: string) {
  const choice = byUrl.get(url)?.[0];
  if (!choice) return undefined;
  return publishers.get(choice.domain)?.documents.find((doc) => doc.url === url)
    ?.region;
}

export function knownPublisher(slug: string): Publisher | null {
  if (!/^[a-z0-9.-]{1,80}$/.test(slug)) return null;
  const publisher =
    publishers.get(slug) ??
    [...publishers.values()].find((item) => item.slug === slug);
  if (publisher) return publisher;
  const shared = cataloguePublisher(slug);
  if (!shared.privacyOnly) return null;
  const alias = matchPublishers(slug).find((item) => item.domain === slug);
  return alias
    ? {
        name: alias.name,
        domain: slug,
        slug,
        relatedSlug: shared.domain,
        documents: [],
      }
    : null;
}

export function readingChoicePath(locale: Locale, choice: ReadingChoice) {
  const base = "/" + locale + "/before-you-agree/" + choice.slug;
  return choice.document ? base + "?document=" + choice.document : base;
}

export function readingUrl(raw: string): string | null {
  const linked = documentLink(raw, true);
  if (!linked) return null;
  try {
    return validateAndNormalizePublicUrl(linked).canonicalUrl;
  } catch (error) {
    if (error instanceof UnsafeUrlError) return null;
    throw error;
  }
}

export function resolveReadingQuery(raw: unknown): ReadingQuery {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return { kind: "empty" };
  const lower = value.toLowerCase();
  if (
    [ATELIER.name.toLowerCase(), ATELIER.slug, ATELIER.domain].includes(lower)
  )
    return { kind: "choices", choices: [ATELIER] };
  const isLink = /[/?#]/.test(value);
  const canonical = readingUrl(value);
  let query = lower;
  if (canonical) {
    const url = new URL(canonical);
    query = url.hostname.replace(/^www\./, "");
    if (query === ATELIER.domain)
      return { kind: "choices", choices: [ATELIER] };
    const docs = byUrl.get(canonical);
    if (docs) return { kind: "choices", choices: docs };
    if (url.pathname !== "/" || url.search) return { kind: "unknown_url" };
  } else if (isLink) return { kind: "unknown_url" };
  const choices = new Map<string, ReadingChoice>();
  for (const match of matchPublishers(query)) {
    if (
      canonical &&
      match.domain !== query &&
      match.domain !== cataloguePublisher(query).domain
    )
      continue;
    const publisher = knownPublisher(match.domain);
    if (!publisher) continue;
    choices.set(match.domain, {
      name: publisher.name,
      slug: publisher.slug,
      domain: match.domain,
      relatedSlug: publisher.relatedSlug,
    });
  }
  for (const { name, domain, slug } of publishers.values()) {
    if ([name.toLowerCase(), domain, slug].includes(query)) {
      choices.set(domain, { name, domain, slug });
    }
  }
  if (choices.size) return { kind: "choices", choices: [...choices.values()] };
  return { kind: canonical || isLink ? "unknown_url" : "unknown_name" };
}

export {
  parseWatchSelection,
  WATCH_DOCUMENT_IDS,
  type WatchDocumentId,
} from "@/domain/before-you-agree";
import type { WatchDocumentId } from "@/domain/before-you-agree";

const WATCH_URLS: Record<
  Locale,
  Record<
    WatchDocumentId,
    {
      readonly url: string;
      readonly title: string;
      readonly category: "pricing" | "tos" | "privacy" | "other";
    }
  >
> = {
  fr: {
    pricing: {
      url: "https://atelier-lumen.example/fr/pricing",
      title: "Tarifs",
      category: "pricing",
    },
    terms: {
      url: "https://atelier-lumen.example/fr/terms",
      title: "Conditions",
      category: "tos",
    },
    privacy: {
      url: "https://atelier-lumen.example/fr/privacy",
      title: "Confidentialité",
      category: "privacy",
    },
    help: {
      url: "https://atelier-lumen.example/fr/help",
      title: "Aide",
      category: "other",
    },
  },
  en: {
    pricing: {
      url: "https://atelier-lumen.example/en/pricing",
      title: "Pricing",
      category: "pricing",
    },
    terms: {
      url: "https://atelier-lumen.example/en/terms",
      title: "Terms",
      category: "tos",
    },
    privacy: {
      url: "https://atelier-lumen.example/en/privacy",
      title: "Privacy",
      category: "privacy",
    },
    help: {
      url: "https://atelier-lumen.example/en/help",
      title: "Help",
      category: "other",
    },
  },
};

export function watchTarget(locale: Locale, id: WatchDocumentId) {
  return WATCH_URLS[locale][id];
}

const feedbackBuckets = new Map<string, number[]>();

export function reviewFeedback(input: {
  readonly message: unknown;
  readonly slug: unknown;
  readonly questionId: unknown;
  readonly locale: unknown;
  readonly actorKey: string;
  readonly now: number;
}):
  | {
      ok: true;
      message: string;
      slug: string;
      questionId: string | null;
      locale: Locale;
    }
  | { ok: false; error: "invalid" | "limited" } {
  if (input.locale !== "fr" && input.locale !== "en")
    return { ok: false, error: "invalid" };
  if (
    typeof input.slug !== "string" ||
    !/^[a-z0-9.-]{1,80}$/.test(input.slug)
  ) {
    return { ok: false, error: "invalid" };
  }
  if (typeof input.message !== "string") return { ok: false, error: "invalid" };
  const message = input.message.trim();
  if (message.length < 8 || message.length > 500)
    return { ok: false, error: "invalid" };
  const emails = message.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  if (
    emails.some(
      (email) => email.toLowerCase() !== "support@atelier-lumen.example",
    )
  ) {
    return { ok: false, error: "invalid" };
  }
  const questionId =
    typeof input.questionId === "string" &&
    /^[a-z-]{1,40}$/.test(input.questionId)
      ? input.questionId
      : null;
  const recent = (feedbackBuckets.get(input.actorKey) ?? []).filter(
    (stamp) => input.now - stamp < 60 * 60 * 1000,
  );
  if (recent.length >= 5) return { ok: false, error: "limited" };
  recent.push(input.now);
  feedbackBuckets.set(input.actorKey, recent);
  return {
    ok: true,
    message,
    slug: input.slug,
    questionId,
    locale: input.locale,
  };
}

export function resetFeedbackLimits(): void {
  feedbackBuckets.clear();
}

export function serviceName(value: string) {
  return (
    value.length <= 50 &&
    /^(?=.*\p{L})(?!.*\d{7})[\p{L}\d][\p{L}\d&+-]*(?: [\p{L}\d&+-]+){0,3}$/u.test(
      value,
    )
  );
}
export function exactService(raw: string, prompt = "", locale: Locale = "fr") {
  const named = paymentPublishers.find(
    (provider) =>
      provider.name.toLowerCase() ===
      raw.toLowerCase().replace(/ cameroon$/, " cameroun"),
  );
  if (named) {
    const primary = named.documents[0].url;
    if (
      primary === mobileMoneySources.card &&
      !/\b(?:carte|card|mastercard)\b/iu.test(
        prompt.replace(/\b(?:carte[- ]+sim|sim[- ]+card)\b/giu, ""),
      )
    )
      return locale === "fr"
        ? mobileMoneySources.termsFr
        : mobileMoneySources.om;
    return primary;
  }
  const result = resolveReadingQuery(raw);
  if (result.kind !== "choices" || result.choices.length !== 1) return;
  const choice = result.choices[0];
  if (
    choice &&
    [choice.name.toLowerCase(), choice.slug, choice.domain].includes(
      raw.toLowerCase(),
    )
  )
    return "https://" + choice.domain + "/";
}
export function serviceCandidates(
  name: string,
  rows: readonly { url: string; title: string }[],
) {
  const domains = new Map<
    string,
    {
      domain: string;
      title: string;
      exact: boolean;
      home: boolean;
      paths: Set<string>;
    }
  >();
  if (!serviceName(name)) return [];
  const compact = (s: string) => s.toLowerCase().replace(/[- &+]/gu, "");
  const brand = compact(name);
  const words = name.split(" ");
  const country = exactArea(words.at(-1) ?? "");
  const parent = compact(words.slice(0, -1).join(" "));

  for (const row of rows.slice(0, 10)) {
    const link = readingUrl(row.url);
    if (!link) continue;
    const url = new URL(link);
    const domain = url.hostname.replace(/^www\./u, "");
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.search ||
      !/^[a-z0-9-]+\.(?:(?:co|com|org|net)\.[a-z]{2}|[a-z]{2,})$/u.test(domain)
    )
      continue;
    const stem = compact(domain.split(".")[0] ?? "");
    const title = row.title.slice(0, 140);
    const local =
      !!country &&
      domain.endsWith("." + country.toLowerCase()) &&
      stem === parent;
    const namedDomain =
      domain.replaceAll(".", "").replaceAll("-", "") === brand;
    const mentions = compact(title).includes(
      local || namedDomain ? stem : brand,
    );

    // Product domains can include a suffix. Show them for confirmation only.
    const exact = stem === brand || local || namedDomain;
    if (
      !exact &&
      !(
        mentions &&
        ((brand.length >= 4 && stem.startsWith(brand)) ||
          (!country && parent.length >= 3 && stem === parent))
      )
    )
      continue;
    const item = domains.get(domain) ?? {
      domain,
      title: "",
      exact,
      home: false,
      paths: new Set<string>(),
    };
    if (mentions) {
      item.paths.add(url.pathname);
      if (!item.title || url.pathname === "/") item.title = title;
    }
    if (url.pathname === "/") item.home = true;
    domains.set(domain, item);
  }
  return [...domains.values()]
    .filter((item) => item.exact || item.paths.size >= 2)
    .map(({ paths, ...item }) => ({ ...item, mentions: paths.size }));
}

export function matchServiceDomain(
  name: string,
  rows: readonly { url: string; title: string }[],
) {
  const candidates = serviceCandidates(name, rows);
  const only = candidates[0];
  if (candidates.length === 1 && only?.exact && only.home && only.mentions)
    return "https://" + only.domain + "/";
}
