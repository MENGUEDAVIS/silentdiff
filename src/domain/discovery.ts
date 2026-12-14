import { z } from "zod";
export const DOCUMENT_CATEGORIES = [
  "tos",
  "privacy",
  "pricing",
  "api",
  "licenses",
  "other",
] as const;

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

// A company search targets a host. Never discard the path or query of a
// document pasted into that same field. The server validates the full URL.
export function documentLink(input: string, explicit = false): string | null {
  const value = input.trim();
  if (!value) return null;
  const raw = /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
    ? value
    : `https://${value}`;
  if (explicit) return raw;
  try {
    const url = new URL(raw);
    const query = [...url.searchParams.keys()].some(
      (key) => !/^(?:utm_.*|gclid|fbclid|msclkid)$/i.test(key),
    );
    return url.pathname !== "/" || query || /^#[!/]/.test(url.hash)
      ? raw
      : null;
  } catch {
    return null;
  }
}

export function directPath(locale: "en" | "fr") {
  return `/${locale}?direct=1#explore`;
}

export const DocumentCandidateSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  category: z.enum(DOCUMENT_CATEGORIES),
  officialUrl: z.string().url(),
  description: z.string(),
  locale: z.string(),
  region: z.string(),
  alreadyMonitored: z.boolean(),
  verifiedBy: z.enum([
    "curated_catalogue",
    "provider_verified",
    "provider_discovered",
    "user_supplied",
  ]),
});
export type VerifiedDocumentCandidate = Readonly<
  z.infer<typeof DocumentCandidateSchema>
>;

// Leave room for every requested topic, preserving the publisher's order.
export function limitCandidates(items: readonly VerifiedDocumentCandidate[]) {
  const limit = 6;
  if (items.length <= limit) return items;
  const categories = new Set<DocumentCategory>();
  const selected = new Set<VerifiedDocumentCandidate>();
  for (const item of items) {
    if (!categories.has(item.category)) selected.add(item);
    categories.add(item.category);
  }
  for (const item of items) {
    if (selected.size === limit) break;
    selected.add(item);
  }
  return items.filter((item) => selected.has(item));
}

export type DiscoveryOutcome =
  | {
      readonly status: "found";
      readonly domain: string;
      readonly candidates: readonly VerifiedDocumentCandidate[];
    }
  | {
      readonly status: "no_results";
      readonly domain: string;
      readonly reason: string;
    }
  | {
      readonly status: "unreachable";
      readonly domain: string;
      readonly reason: string;
    };

/**
 * Evidence-first discovery invariant:
 * SilentDiff NEVER fabricates or guesses document URLs for unknown domains.
 * If no official-domain document candidate is returned by the catalogue or provider,
 * return an explicit `no_results` outcome so the user can submit a direct URL.
 */
export function buildDiscoveryOutcome(
  domain: string,
  candidates: readonly VerifiedDocumentCandidate[],
): DiscoveryOutcome {
  if (candidates.length === 0) {
    return Object.freeze({
      status: "no_results",
      domain,
      reason:
        "No official-domain document candidates were found for this domain and category selection.",
    });
  }
  return Object.freeze({
    status: "found",
    domain,
    candidates: Object.freeze([...candidates]),
  });
}

export function discoveryCategories(
  raw: unknown,
  limit: 2 | 3 = 2,
): DocumentCategory[] {
  const categories = typeof raw === "string" ? raw.split(",") : [];
  const valid = categories.filter((item): item is DocumentCategory =>
    DOCUMENT_CATEGORIES.some((category) => category === item),
  );
  return valid.length
    ? [...new Set(valid)].slice(0, limit)
    : ["tos", "privacy"];
}

export function catalogueSelection(raw: unknown): string[] {
  if (typeof raw !== "string" || raw.length > 386) return [];
  const ids = raw.split(",");
  return ids.length <= 3 && ids.every((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
    ? [...new Set(ids)]
    : [];
}

export function catalogueRegion(raw: unknown): string {
  return typeof raw === "string" &&
    /^(?:[A-Z]{2}|Global|Other regions)$/.test(raw)
    ? raw
    : "";
}

export function cataloguePath(
  locale: "en" | "fr",
  company: string,
  categories: readonly DocumentCategory[],
  selected: readonly string[] = [],
  region = "",
) {
  const query = new URLSearchParams({
    company,
    categories: [...new Set(categories)].join(","),
  });
  if (selected.length) query.set("selected", selected.join(","));
  if (region) query.set("region", region);
  return `/${locale}?${query}#explore`;
}
