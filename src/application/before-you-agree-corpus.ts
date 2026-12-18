import {
  buildClauseReport,
  type OfferId,
  type QuestionId,
  type ReadingDocument,
  type ReadingLanguage,
} from "@/domain/before-you-agree";
import { loadVerifiedFixture } from "@/fixtures/registry";
import type { AtelierTextId } from "@/fixtures/before-you-agree-texts";

/** Fixed clock for the fictional sheet. Reading never calls a provider. */
export const ATELIER_READING_AT = "2026-12-18T12:00:00.000Z";

const SPEC: Record<
  AtelierTextId,
  {
    readonly logicalId: string;
    readonly title: string;
    readonly topics: readonly QuestionId[];
    readonly quality: ReadingDocument["quality"];
    readonly usableUntil?: string;
  }
> = {
  "atelier-pricing-fr": {
    logicalId: "pricing",
    title: "Tarifs",
    topics: ["price"],
    quality: "complete_capture",
  },
  "atelier-pricing-en": {
    logicalId: "pricing",
    title: "Pricing",
    topics: ["price"],
    quality: "complete_capture",
  },
  "atelier-terms-fr-v1": {
    logicalId: "terms",
    title: "Conditions",
    topics: ["renewal", "refund", "content-rights", "close-account", "contact"],
    quality: "complete_capture",
  },
  "atelier-terms-fr-v2": {
    logicalId: "terms",
    title: "Conditions",
    topics: [
      "renewal",
      "refund",
      "ai-training",
      "content-rights",
      "close-account",
      "contact",
    ],
    quality: "complete_capture",
  },
  "atelier-terms-en-v1": {
    logicalId: "terms",
    title: "Terms",
    topics: ["renewal", "refund", "content-rights", "close-account", "contact"],
    quality: "complete_capture",
  },
  "atelier-terms-en-v2": {
    logicalId: "terms",
    title: "Terms",
    topics: [
      "renewal",
      "refund",
      "ai-training",
      "content-rights",
      "close-account",
      "contact",
    ],
    quality: "complete_capture",
  },
  "atelier-privacy-fr": {
    logicalId: "privacy",
    title: "Confidentialité",
    topics: ["data-collected", "recipients", "ai-training", "sensitive-data"],
    quality: "complete_capture",
  },
  "atelier-privacy-en": {
    logicalId: "privacy",
    title: "Privacy",
    topics: ["data-collected", "recipients", "ai-training", "sensitive-data"],
    quality: "complete_capture",
  },
  "atelier-help-fr": {
    logicalId: "help",
    title: "Aide",
    topics: ["refund", "contact"],
    quality: "complete_capture",
  },
  "atelier-help-en": {
    logicalId: "help",
    title: "Help",
    topics: ["refund", "contact"],
    quality: "complete_capture",
  },
  "atelier-addendum-fr": {
    logicalId: "billing-addendum",
    title: "Avenant de facturation",
    topics: ["price"],
    quality: "paused",
  },
  "atelier-addendum-en": {
    logicalId: "billing-addendum",
    title: "Billing addendum",
    topics: ["price"],
    quality: "paused",
  },
  "atelier-cookies-fr": {
    logicalId: "cookies",
    title: "Cookies",
    topics: ["sensitive-data"],
    quality: "partial_capture",
  },
  "atelier-cookies-en": {
    logicalId: "cookies",
    title: "Cookies",
    topics: ["sensitive-data"],
    quality: "partial_capture",
  },
  "atelier-restricted-fr": {
    logicalId: "internal-schedule",
    title: "Calendrier interne",
    topics: ["refund"],
    quality: "access_restricted",
  },
  "atelier-restricted-en": {
    logicalId: "internal-schedule",
    title: "Internal schedule",
    topics: ["refund"],
    quality: "access_restricted",
  },
  "atelier-promo-fr": {
    logicalId: "promo",
    title: "Promotion",
    topics: ["price"],
    quality: "complete_capture",
    usableUntil: "2026-06-01T00:00:00.000Z",
  },
  "atelier-promo-en": {
    logicalId: "promo",
    title: "Promotion",
    topics: ["price"],
    quality: "complete_capture",
    usableUntil: "2026-06-01T00:00:00.000Z",
  },
  "atelier-status-fr": {
    logicalId: "status",
    title: "État du site",
    topics: ["price"],
    quality: "source_unavailable",
  },
  "atelier-status-en": {
    logicalId: "status",
    title: "Site status",
    topics: ["price"],
    quality: "source_unavailable",
  },
};

export function atelierDocuments(): readonly ReadingDocument[] {
  return (Object.keys(SPEC) as AtelierTextId[]).map((versionId) => {
    const fixture = loadVerifiedFixture(versionId);
    const spec = SPEC[versionId];
    const language: ReadingLanguage = versionId.includes("-fr") ? "fr" : "en";
    return {
      versionId,
      logicalId: spec.logicalId,
      title: spec.title,
      canonicalUrl: fixture.sourceUrl,
      category: fixture.category === "api" ? "other" : fixture.category,
      language,
      observedAt: fixture.observedAtUtc,
      ...(spec.usableUntil ? { usableUntil: spec.usableUntil } : {}),
      topics: spec.topics,
      quality: spec.quality,
      normalizedText: fixture.content,
      sha256: fixture.sha256,
      market: "FR" as const,
    };
  });
}

export function atelierReport(
  language: ReadingLanguage,
  offerId: OfferId,
  now = new Date(ATELIER_READING_AT),
) {
  return buildClauseReport({
    documents: atelierDocuments(),
    offerId,
    language,
    now,
  });
}
