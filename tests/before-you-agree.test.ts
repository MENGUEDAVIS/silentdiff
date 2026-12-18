import { describe, expect, it } from "vitest";
import { authDestination } from "@/application/auth-destination";
import {
  knownPublisher,
  readingChoicePath,
  readingUrl,
  resetFeedbackLimits,
  resolveReadingQuery,
  reviewFeedback,
} from "@/application/before-you-agree";
import { atelierReport } from "@/application/before-you-agree-corpus";
import { loadConfig } from "@/config";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { POPULAR_SOURCES, matchPublishers } from "@/data/popular-sources";
import {
  acceptModelDraft,
  claimIsSupported,
  analysisCacheKey,
  createAnalysisCache,
  evidenceMatches,
  watchedSourceWouldNotify,
  withholdPausedCitations,
  takeaways,
  visibleQuestionIds,
  type ClauseReport,
} from "@/domain/before-you-agree";
import { isEligibleForNotification } from "@/domain/subscription";
import { loadVerifiedFixture } from "@/fixtures/registry";

function answer(
  report: ClauseReport,
  id: ClauseReport["answers"][number]["questionId"],
) {
  const found = report.answers.find((item) => item.questionId === id);
  if (!found) throw new Error(`Missing ${id}`);
  return found;
}

describe("Before You Agree — Atelier Lumen", () => {
  it("shows the annual charge behind a monthly price, in both interface languages", () => {
    for (const language of ["fr", "en"] as const) {
      const report = atelierReport(language, "lumen-plus");
      const price = answer(report, "price");
      expect(price.value).toMatchObject({
        kind: "price",
        displayed: { amount: "10", currency: "EUR", period: "month" },
        billed: {
          amount: "120",
          currency: "EUR",
          period: "year",
          cadence: "once",
        },
        monthlyDisplayIsPaymentOption: false,
      });
      const renewal = answer(report, "renewal");
      expect(renewal.value).toMatchObject({
        automatic: true,
        cancellationIsRefund: false,
      });
      const refund = answer(report, "refund");
      expect(refund.state).toBe("conflicting");
      expect(refund.value).toBeUndefined();
      const excerpts = refund.evidence.map((item) => item.excerpt).join("\n");
      expect(excerpts).toMatch(language === "fr" ? /7 jours/ : /7 days/);
      expect(excerpts).toMatch(language === "fr" ? /seulement si/ : /only if/);
      expect(excerpts).toMatch(language === "fr" ? /30 jours/ : /30 days/);
      expect(excerpts).not.toMatch(
        language === "fr" ? /dans les 1 jours/ : /within 1 days/,
      );
      for (const item of price.evidence) {
        const fixture = loadVerifiedFixture(item.versionId);
        expect(
          evidenceMatches(
            {
              versionId: fixture.versionId,
              sha256: fixture.sha256,
              normalizedText: fixture.content,
            },
            item,
          ),
        ).toBe(true);
      }
      expect(report.changes[0]).toMatchObject({
        previousDays: 14,
        currentDays: 7,
      });
      expect(JSON.stringify(report)).not.toContain(
        "débitéée chaque mois à hauteur de 10",
      );
      expect(JSON.stringify(report)).not.toContain(
        "charged every month at 10 EUR",
      );
      expect(JSON.stringify(report)).not.toContain("à 1 €");
      expect(JSON.stringify(report)).not.toContain("at 1 EUR");
    }
  });

  it("keeps a second offer, a store channel and a trial distinct", () => {
    const plus = atelierReport("en", "lumen-plus");
    const studio = atelierReport("en", "lumen-studio");
    expect(answer(studio, "price").value).toMatchObject({
      displayed: { amount: "20", currency: "USD", period: "month" },
      billed: {
        amount: "20",
        currency: "USD",
        period: "month",
        cadence: "each_period",
      },
      monthlyDisplayIsPaymentOption: true,
    });
    expect(answer(studio, "refund").state).toBe(
      "not_found_in_reviewed_documents",
    );
    expect(answer(plus, "price").conditionKeys).toContain(
      "trial_is_not_refund_deadline",
    );
    expect(answer(plus, "price").conditionKeys).toContain(
      "store_billed_by_store",
    );
    expect(answer(plus, "refund").conditionKeys).toContain(
      "store_refund_follows_store",
    );
    expect(answer(plus, "refund").conditionKeys).toContain(
      "cancellation_is_not_a_refund",
    );
  });

  it("does not treat an assistant or a negation as the opposite conclusion", () => {
    const report = atelierReport("fr", "lumen-plus");
    const ai = answer(report, "ai-training");
    expect(ai.value).toMatchObject({
      assistantAuthorizesTraining: false,
      defaultTraining: "not_used",
      exception: "optional_improve_lumen",
      enterprise: "excluded",
    });
    const sensitive = answer(report, "sensitive-data");
    expect(sensitive.state).toBe("insufficient_evidence");
    expect(sensitive.presentation).toBe("passages_only");
    expect(sensitive.value).toBeUndefined();
    expect(JSON.stringify(sensitive)).not.toContain(
      "collecte votre localisation précise afin",
    );
    const close = answer(report, "close-account");
    expect(close.value).toMatchObject({
      cancelLeavesAccountOpen: true,
      deletionErasesBackupsImmediately: false,
      invoicesKeptYears: 5,
    });
  });

  it("rejects a citation from the wrong version and a model that ignores a negation", () => {
    const current = loadVerifiedFixture("atelier-terms-fr-v2");
    const previous = loadVerifiedFixture("atelier-terms-fr-v1");
    const start = current.content.indexOf("dans les 7 jours");
    const excerpt = current.content.slice(start - 40, start + 20);
    expect(
      evidenceMatches(
        {
          versionId: previous.versionId,
          sha256: previous.sha256,
          normalizedText: previous.content,
        },
        {
          versionId: previous.versionId,
          sha256: previous.sha256,
          start: current.content.indexOf(excerpt),
          end: current.content.indexOf(excerpt) + excerpt.length,
          excerpt,
          offsetUnit: "utf16-code-unit",
        },
      ),
    ).toBe(false);
    const report = atelierReport("fr", "lumen-plus");
    const evidence = answer(report, "refund").evidence[0];
    if (!evidence) throw new Error("missing evidence");
    expect(
      acceptModelDraft(
        {
          polarity: "refund_unconditional",
          evidence: [evidence],
        },
        [],
      ),
    ).toEqual({ ok: false, reason: "unknown_version" });
    const documents = [
      {
        versionId: evidence.versionId,
        sha256: evidence.sha256,
        normalizedText: current.content,
        quality: "complete_capture" as const,
        logicalId: "terms",
        title: "Conditions",
        canonicalUrl: evidence.canonicalUrl,
        category: "tos" as const,
        language: "fr" as const,
        observedAt: evidence.observedAt,
        topics: ["refund" as const],
        market: "FR" as const,
      },
    ];
    expect(
      acceptModelDraft(
        {
          polarity: "refund_unconditional",
          evidence: [
            {
              versionId: evidence.versionId,
              sha256: evidence.sha256,
              start: evidence.start,
              end: evidence.end,
              excerpt: evidence.excerpt,
            },
          ],
        },
        documents,
      ).ok,
    ).toBe(false);
    expect(acceptModelDraft({ polarity: "nope" }, documents)).toMatchObject({
      ok: false,
      reason: "invalid_shape",
    });
  });

  it("checks complete numbers and never interprets an unrelated quote as an unconditional claim", () => {
    const evidence = [{ excerpt: "Le prix annuel est de 120 €." }];
    expect(claimIsSupported("supported_by_excerpt", evidence, "120")).toBe(
      true,
    );
    expect(claimIsSupported("supported_by_excerpt", evidence, "2")).toBe(false);
    expect(
      claimIsSupported("supported_by_excerpt", [{ excerpt: "1 200 €" }], "200"),
    ).toBe(false);
    for (const polarity of [
      "refund_unconditional",
      "monthly_payment",
      "trains_by_default",
      "collects_precise_location",
    ] as const) {
      expect(claimIsSupported(polarity, evidence)).toBe(false);
    }
  });

  it("keeps a newer cached report and never serves a private one as public", () => {
    const report = atelierReport("en", "lumen-plus");
    const cache = createAnalysisCache();
    const key = analysisCacheKey({
      visibility: "public",
      offerId: "lumen-plus",
      language: "en",
      documents: [
        { versionId: "a", sha256: "b".repeat(64), quality: "complete_capture" },
      ],
    });
    cache.remember("public", key, 2, report);
    const older = { ...report, analyzedAt: "2000-01-01T00:00:00.000Z" };
    expect(cache.remember("public", key, 1, older).report.analyzedAt).toBe(
      report.analyzedAt,
    );
    const privateKey = analysisCacheKey({
      visibility: "private",
      ownerId: "user-a",
      offerId: "lumen-plus",
      language: "en",
      documents: [
        { versionId: "a", sha256: "b".repeat(64), quality: "complete_capture" },
      ],
    });
    cache.remember("private", privateKey, 1, report);
    expect(cache.read("public", privateKey)).toBeUndefined();
    expect(() =>
      analysisCacheKey({
        visibility: "public",
        ownerId: "user-a",
        offerId: "lumen-plus",
        language: "en",
        documents: [],
      }),
    ).toThrow(/owner/);
    const cited = answer(report, "price").evidence[0]?.canonicalUrl;
    if (!cited) throw new Error("missing price evidence");
    const paused = withholdPausedCitations(report, [cited]);
    expect(answer(paused, "price").state).toBe("unavailable");
    expect(answer(paused, "price").value).toBeUndefined();
  });

  it("notifies only an eligible watch of the source that actually changed", () => {
    const pricing = "https://atelier-lumen.example/fr/pricing";
    const terms = "https://atelier-lumen.example/fr/terms";
    expect(watchedSourceWouldNotify([pricing], terms)).toBe(false);
    expect(watchedSourceWouldNotify([pricing], pricing)).toBe(true);
    expect(watchedSourceWouldNotify([pricing], "javascript:alert(1)")).toBe(
      false,
    );
    const now = new Date("2026-12-18T12:00:00.000Z");
    expect(
      isEligibleForNotification(
        "cancelled",
        new Date("2027-01-01T00:00:00.000Z"),
        now,
      ),
    ).toBe(false);
    expect(
      isEligibleForNotification(
        "active",
        new Date("2027-01-01T00:00:00.000Z"),
        now,
      ),
    ).toBe(true);
  });

  it("resolves publishers locally and does not collapse homonyms", () => {
    expect(resolveReadingQuery("").kind).toBe("empty");
    expect(resolveReadingQuery("Atelier Lumen")).toMatchObject({
      kind: "choices",
      choices: [{ slug: "atelier-lumen" }],
    });
    expect(
      resolveReadingQuery("https://atelier-lumen.example/fr/pricing?ref=mail"),
    ).toMatchObject({
      kind: "choices",
      choices: [{ slug: "atelier-lumen" }],
    });
    const orange = matchPublishers("orange");
    expect(orange.length).toBeGreaterThan(1);
    expect(resolveReadingQuery("orange").kind).toBe("choices");
    expect(matchPublishers("instagram")[0]?.domain).toBe("instagram.com");
    expect(matchPublishers("instagram")[0]?.relatedDomain).toBe("facebook.com");
    expect(
      resolveReadingQuery("https://user:secret@evil.test/private"),
    ).toEqual({
      kind: "unknown_url",
    });
    expect(
      JSON.stringify(resolveReadingQuery("https://evil.test/track?token=abc")),
    ).not.toContain("token");
    const next =
      "/fr/before-you-agree/atelier-lumen?offer=lumen-plus&watch=pricing&next=https://evil.test";
    expect(authDestination(next, "fr")).toBe(
      "/fr/before-you-agree/atelier-lumen?offer=lumen-plus&watch=pricing",
    );
    expect(
      authDestination("/fr/before-you-agree/atelier-lumen?offer=nope", "fr"),
    ).toBeNull();
    expect(
      authDestination(
        "/fr/app/before-you-agree?link=https://secret.example/a",
        "fr",
      ),
    ).toBe("/fr/app/before-you-agree");
  });

  it("follows the demo flag and rejects personal addresses in reports", () => {
    expect(
      loadConfig({ SILENTDIFF_DEMO_MODE: "true" }).flags.enableBeforeYouAgree,
    ).toBe(true);
    expect(
      loadConfig({
        SILENTDIFF_DEMO_MODE: "false",
        DATABASE_URL:
          "postgres://silentdiff:silentdiff@127.0.0.1:5432/silentdiff",
        CONTEXT_DEV_API_KEY: "test-key",
        SESSION_SECRET: "dev-only-session-secret-change-in-production",
      }).flags.enableBeforeYouAgree,
    ).toBe(false);
    expect(
      loadConfig({ ENABLE_BEFORE_YOU_AGREE: "false" }).flags
        .enableBeforeYouAgree,
    ).toBe(false);
    resetFeedbackLimits();
    expect(
      reviewFeedback({
        message: "The refund days do not match the terms.",
        slug: "atelier-lumen",
        questionId: "refund",
        locale: "en",
        actorKey: "reader",
        now: 1_000,
      }).ok,
    ).toBe(true);
    expect(
      reviewFeedback({
        message: "Write me at person@example.com about this clause.",
        slug: "atelier-lumen",
        questionId: null,
        locale: "fr",
        actorKey: "reader-2",
        now: 1_000,
      }),
    ).toEqual({ ok: false, error: "invalid" });
  });
});

describe("catalogue and guided reading", () => {
  it("finds static publishers by name, domain, root URL and exact document", () => {
    for (const search of ["Stripe", "stripe.com", "https://www.stripe.com/"]) {
      expect(resolveReadingQuery(search)).toMatchObject({
        kind: "choices",
        choices: [{ slug: "stripe" }],
      });
    }
    for (const company of PUBLIC_CATALOGUE_COMPANIES) {
      expect(resolveReadingQuery(company.name)).toMatchObject({
        kind: "choices",
      });
    }
  });

  it("keeps every public document selectable, with only its public reference in the route", () => {
    for (const url of [
      ...POPULAR_SOURCES.map((source) => source.sourceUrl),
      ...PUBLIC_CATALOGUE_COMPANIES.flatMap((c) =>
        c.documents.map((doc) => doc.officialUrl),
      ),
    ]) {
      const result = resolveReadingQuery(url);
      if (result.kind !== "choices" || !result.choices[0])
        throw new Error("Missing public document: " + url);
      const choice = result.choices[0];
      const shown = knownPublisher(choice.slug);
      const route = new URL(
        readingChoicePath("en", choice),
        "https://silentdiff.example",
      );
      expect(route.searchParams.get("document")).toBeTruthy();
      expect(route.href).not.toContain(encodeURIComponent(url));
      expect(
        shown?.documents.find(
          (d) => d.reference === route.searchParams.get("document"),
        )?.url,
      ).toBe(new URL(url).href);
    }
    expect(
      resolveReadingQuery("https://stripe.com/pricing?market=cameroon").kind,
    ).toBe("unknown_url");
    expect(readingUrl("stripe.com/pricing?market=cameroon")).toBe(
      "https://stripe.com/pricing?market=cameroon",
    );
    expect(readingUrl("https://user:private@stripe.com/")).toBeNull();
  });

  it("keeps intent highlights relevant while leaving unresolved issues available", () => {
    const { answers } = atelierReport("fr", "lumen-plus");
    expect(takeaways(answers, "data").map((a) => a.questionId)).toContain(
      "ai-training",
    );
    expect(takeaways(answers, "leave").map((a) => a.questionId)).toContain(
      "close-account",
    );
    expect(takeaways(answers, "data").map((a) => a.questionId)).not.toContain(
      "refund",
    );
    expect(visibleQuestionIds("data", answers)).toContain("refund");
  });
});
