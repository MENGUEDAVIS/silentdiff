import { changeSummary } from "@/domain/change-summary";
import type { Locale } from "@/i18n/messages";
import { computeDeterministicDiff } from "@/domain/diff";
import { loadVerifiedFixture } from "@/fixtures/registry";

const sampleId = "northstar-pricing-v2";
export function sampleChange(id: string) {
  if (id !== sampleId) return null;
  const before = loadVerifiedFixture("northstar-pricing-v1");
  const after = loadVerifiedFixture(id);
  return {
    companyName: after.companyName,
    documentTitle: "Pricing",
    sourceUrl: after.sourceUrl,
    detectedAt: after.observedAtUtc,
    oldDate: before.observedAtUtc,
    diff: computeDeterministicDiff(before.content, after.content),
    summaries: {
      fr: undefined,
      en: undefined,
      frReview: undefined,
      enReview: undefined,
    },
  };
}

export function demoChanges(locale: Locale) {
  const change = sampleChange(sampleId);
  if (!change) return [];
  const { companyName, documentTitle, sourceUrl, detectedAt, diff } = change;
  return [
    {
      id: sampleId,
      companyName,
      documentTitle,
      sourceUrl,
      detectedAt,
      addedCount: diff.addedCount,
      removedCount: diff.removedCount,
      summary: changeSummary(diff, locale),
    },
  ];
}
