import { it, expect, vi } from "vitest";
import {
  matchesCountry,
  mentionedAreas,
  countries,
} from "@/domain/reading-scope";
import {
  particularClauses,
  analyzeSuppliedPages,
  readingExcerpts,
} from "@/domain/supplied-reading";
import { shareablePolicy } from "@/domain/reading-library";
import { normalizeDocumentText } from "@/domain/diff";
import {
  collectSuppliedReading,
  memoryReadingStore,
} from "@/application/supplied-reading";
function page(text: string) {
  return {
    ...normalizeDocumentText(text),
    versionId: "v",
    canonicalUrl: "https://example.org/terms",
    title: "Conditions",
    observedAt: "2026-12-18T00:00:00Z",
  };
}
it.each([
  ["Si vous habitez en France :", "FR"],
  ["If you live in France:", "FR"],
  ["For users in the U.S.", "US"],
  ["Côte d’Ivoire", "CI"],
  ["European Economic Area", "EEA"],
])(
  "keeps the section under %s out of general conclusions and Bedrock",
  (title, code) => {
    const pages = [page(title + "\nBusiness accounts\nNo refunds.")];
    const question = "Et au Cameroun ?";
    expect(analysis(pages)).toBeNull();
    expect(readingExcerpts(pages, "refund", question)).toEqual([]);
    expect(particularClauses(pages, "refund", question)).toMatchObject([
      { areas: [code], profiles: ["business"], excerpt: "No refunds." },
    ]);
  },
);
function analysis(pages: ReturnType<typeof page>[]) {
  return analyzeSuppliedPages(pages).find((f) => f.questionId === "refund")
    ?.summary;
}
it("keeps a qualification on a separate line with the quote", () => {
  const text = "No refunds.\nExcept for residents of Canada.";
  expect(analysis([page(text)])).toBeNull();
  expect(particularClauses([page(text)], "refund")[0]?.excerpt).toBe(text);
});
it("compares countries without treating all territories as EU members", () => {
  expect(countries.length).toBe(249);
  expect(mentionedAreas("Et au Cameroun et en France ?")).toEqual(["CM", "FR"]);
  expect(matchesCountry(["EEA"], "NO")).toBe(true);
  expect(matchesCountry(["EU"], "NO")).toBe(false);
  expect(matchesCountry(["EU"], "FR")).toBe(true);
  expect(matchesCountry(["EU"], "CM")).toBe(false);
  expect(matchesCountry(["US-CA"], "US")).toBe(true);
  expect(mentionedAreas("Contact us if you have questions.")).toEqual([]);
});
it("keeps account exceptions out of public pricing", () => {
  const pages = [
    page(
      "Premium accounts\nNo refunds.\nGeneral terms\nYou can request a refund within 14 days of purchase.",
    ),
  ];
  expect(particularClauses(pages, "refund")).toMatchObject([
    { profiles: ["paid"], excerpt: "No refunds." },
  ]);
  expect(readingExcerpts(pages, "refund").map((e) => e.excerpt)).toEqual([
    "You can request a refund within 14 days of purchase.",
  ]);
});
it("excludes signed and customer-specific links", () => {
  expect(
    shareablePolicy("https://example.org/legal/private/customer-alice/terms"),
  ).toBe(false);
  expect(shareablePolicy("https://example.org/terms?secret=private")).toBe(
    false,
  );
});
it("preserves the catalogue region when reusing verified text", async () => {
  const rawUrl = "https://www.spotify.com/us/legal/end-user-agreement/";
  const now = new Date();
  const read = vi.fn(async () => {
    throw new Error("unexpected read");
  });
  const result = await collectSuppliedReading({
    rawUrl,
    now,
    holderId: "h",
    ipHash: "i",
    question: "refund",
    store: memoryReadingStore(),
    reserve: () => true,
    read,
    lookup: async () => ({
      ...page(
        "Our policy on cancellation of recurring plans is explained in this document. No refunds.",
      ),
      language: "en",
      observedAt: now,
    }),
  });
  expect(read).not.toHaveBeenCalled();
  if (!result.ok) throw new Error("Expected a reading");
  expect(result.reading.pages[0]).toMatchObject({ region: "US", reused: true });
  expect(particularClauses(result.reading.pages, "refund")[0]?.areas).toEqual([
    "US",
  ]);
});
it("does not turn a withdrawn paragraph or a retention question into a training answer", () => {
  const sentence =
    "We may use the information we collect and publicly available information to help train our machine learning or artificial intelligence models for the purposes outlined in this policy.";
  for (const [text, prompt] of [
    [sentence, "How long does X keep my personal data?"],
    [
      sentence + " We no longer use this information to train our AI models.",
      "",
    ],
  ] as const) {
    const found = analyzeSuppliedPages(
      [{ ...page(text), canonicalUrl: "https://x.com/en/privacy" }],
      prompt,
    ).find((f) => f.questionId === "data-collected");
    expect(found?.summary).toBeNull();
  }
});

it("moves a refund exception between countries without changing the general evidence", () => {
  const general = "You can request a refund within 14 days of purchase.";
  const national = "You can request a refund within 30 days of purchase.";
  for (const [country, code] of [
    ["France", "FR"],
    ["Cameroun", "CM"],
    ["", ""],
  ] as const) {
    const pages = [
      page(country ? [general, country, national].join("\n") : general),
    ];
    expect(
      readingExcerpts(pages, "refund").map((item) => item.excerpt),
    ).toEqual([general]);
    const scoped = particularClauses(pages, "refund");
    for (const target of ["FR", "CM"]) {
      expect(
        scoped
          .filter((item) => matchesCountry(item.areas, target))
          .map((item) => item.excerpt),
      ).toEqual(target === code ? [national] : []);
    }
  }
});
