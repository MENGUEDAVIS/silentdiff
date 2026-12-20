import { prepareReading } from "@/domain/reading-retrieval";
import { questionTopic } from "@/domain/reading-questions";
import { evidenceMatches } from "@/domain/before-you-agree";
import { it, expect, vi } from "vitest";
import {
  matchesCountry,
  mentionedAreas,
  requestedScope,
  countries,
} from "@/domain/reading-scope";
import {
  particularClauses,
  regionalExcerpts,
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

it.each(["fr", "en"])(
  "isolates each territory's refund rule in %s",
  (language) => {
    const names = new Intl.DisplayNames(language, { type: "region" });
    for (const country of countries) {
      const name = names.of(country);
      const prompt =
        language === "fr"
          ? "Quel remboursement pour " + name + " ?"
          : "Can I get a refund in " + name + "?";
      expect(requestedScope(prompt).areas, prompt).toEqual([country]);
      const rule =
        language === "fr"
          ? "Vous pouvez demander un remboursement dans les 14 jours suivant le paiement."
          : "You can request a refund within 14 days of purchase.";
      const doc = page(
        [
          name,
          rule,
          names.of(country === "CA" ? "FR" : "CA"),
          "You can request a refund within 30 days of purchase.",
        ].join("\n"),
      );
      expect(
        regionalExcerpts([doc], "refund", prompt, country).passages.map(
          (e) => e.excerpt,
        ),
        prompt,
      ).toEqual([rule]);
    }
  },
);
it("distinguishes a transfer destination from a geographic exclusion", () => {
  const prompt = "Do you store my personal data outside France?";
  const result = (line: string) =>
    regionalExcerpts([page("France\n" + line)], "data-collected", prompt, "FR")
      .passages;
  expect(result("We store your personal data outside France.")).toHaveLength(1);
  expect(
    result("We store your personal data only for users outside France."),
  ).toEqual([]);
});
it("requires both the type of data and evidence of a recipient", () => {
  const doc = page(
    "We use location data to display nearby stores.\nOur payment processors receive your personal data for billing.\nDelivery providers receive your location data for delivery.",
  );
  expect(
    readingExcerpts([doc], "recipients", "Who receives my location data?").map(
      (e) => e.excerpt,
    ),
  ).toEqual(["Delivery providers receive your location data for delivery."]);
});
it("does not infer a wallet freeze policy from a general security promise", () => {
  expect(
    readingExcerpts(
      [
        page(
          "Your wallet is safe and cannot be accessed without authorization.",
        ),
      ],
      "custom",
      "Can you freeze my wallet without warning?",
    ),
  ).toEqual([]);
});

it("keeps province-only rules out of semantic retrieval for the country", () => {
  const pages = [
    {
      ...page("We use your personal data to provide the service."),
      region: "US",
    },
    {
      ...page("We use your personal data to select advertisements."),
      region: "US-CA",
      versionId: "sub",
    },
  ];
  const result = prepareReading(
    pages,
    "data-collected",
    "How do you use my personal data in the United States?",
    "US",
  );
  expect(result.passages.map((p) => p.versionId)).toEqual(["v"]);
});

it("preserves the original offsets of a clause wrapped across two lines", () => {
  const text =
    "Our company uses personal data in order to provide and continually improve\nour services, and for sales and marketing purposes.";
  const doc = page("Privacy notice\n\n" + text);
  const result = prepareReading(
    [doc],
    "data-collected",
    "Comment utilisez-vous mes données personnelles ?",
  );
  expect(
    result.passages.some((p) => p.excerpt === text && evidenceMatches(doc, p)),
  ).toBe(true);
});

it.each([
  ["Who receives my location data?", "We share payment data with banks."],
  [
    "Who receives my transaction data?",
    "We receive transaction data from third parties.",
  ],
  [
    "How long do you retain my location data?",
    "We use your location data to provide relevant offers.",
  ],
  [
    "Are my messages used to train Meta AI?",
    "We use public images sent to Meta to train AI models.",
  ],
  [
    "Does Meta AI use my messages?",
    "We use your messages to provide our services.",
  ],
  [
    "Who owns my uploaded content?",
    "The license does not give you ownership of any content on this platform.",
  ],
  [
    "Quels frais après la période gratuite ?",
    "Carrier fees may apply to text messaging and your data plan.",
  ],
  ["Who pays return shipping?", "Returns and refunds are not available."],
  [
    "Can you freeze my wallet?",
    "The Partner Portal may suspend access for abuse.",
  ],
])("rejects an unrelated operation for %s", (prompt, text) => {
  expect(
    prepareReading([page(text)], questionTopic(prompt), prompt).passages,
  ).toEqual([]);
});

it("accepts a documented recipient of the requested data", () => {
  const prompt = "Who receives my location data?";
  const result = prepareReading(
    [
      page(
        "We share payment data with banks.\nWe provide location data to your carrier.",
      ),
    ],
    questionTopic(prompt),
    prompt,
  );
  expect(result.passages.map((x) => x.excerpt)).toEqual([
    "We provide location data to your carrier.",
  ]);
});

it("adds the official Standard Bank statement without admitting arbitrary nested URLs", () => {
  const url =
    "https://www.standardbank.co.za/southafrica/personal/about-us/legal/privacy-statement";
  expect(shareablePolicy(url)).toBe(true);
  expect(shareablePolicy(url + "?private=1")).toBe(false);
  expect(shareablePolicy(url.replace("standardbank", "other"))).toBe(false);
});
