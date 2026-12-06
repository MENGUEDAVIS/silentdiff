export type DocumentCategory =
  | "tos"
  | "privacy"
  | "pricing"
  | "api"
  | "licenses"
  | "other";

export interface VerifiedDocumentCandidate {
  readonly id: string;
  readonly title: string;
  readonly category: DocumentCategory;
  readonly officialUrl: string;
  readonly description: string;
  readonly locale: string;
  readonly region: string;
  readonly alreadyMonitored: boolean;
  readonly verifiedBy: "curated_catalogue" | "provider_verified";
}

export type DiscoveryOutcome =
  | {
      readonly status: "verified";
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
 * If no verified official document is returned by the catalogue or provider,
 * return an explicit `no_results` outcome so the user can submit a direct URL.
 */
export function buildDiscoveryOutcome(
  domain: string,
  verifiedCandidates: readonly VerifiedDocumentCandidate[],
): DiscoveryOutcome {
  if (verifiedCandidates.length === 0) {
    return Object.freeze({
      status: "no_results",
      domain,
      reason:
        "No verified official documents were found for this domain and category selection.",
    });
  }
  return Object.freeze({
    status: "verified",
    domain,
    candidates: Object.freeze([...verifiedCandidates]),
  });
}
