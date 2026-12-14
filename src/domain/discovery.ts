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
    : ["tos", "pricing"];
}

export function cataloguePath(
  locale: "en" | "fr",
  company: string,
  categories: readonly DocumentCategory[],
) {
  const query = new URLSearchParams({
    company,
    categories: categories.join(","),
  });
  return `/${locale}?${query}#explore`;
}
