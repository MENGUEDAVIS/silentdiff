export type DocumentCategory =
  "tos" | "privacy" | "pricing" | "api" | "licenses" | "other";

export interface VerifiedDocumentCandidate {
  readonly id: string;
  readonly title: string;
  readonly category: DocumentCategory;
  readonly officialUrl: string;
  readonly description: string;
  readonly locale: string;
  readonly region: string;
  readonly alreadyMonitored: boolean;
  readonly verifiedBy:
    "curated_catalogue" | "provider_verified" | "provider_discovered";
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
