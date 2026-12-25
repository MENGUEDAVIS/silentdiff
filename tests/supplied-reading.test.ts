import { suppliedLead } from "@/i18n/before-you-agree";
import { describe, expect, it } from "vitest";
import {
  collectSuppliedReading,
  groupedFindings,
  readingFromRow,
  memoryReadingStore,
  resetReadingLimits,
} from "@/application/supplied-reading";
import { analyzeSuppliedPages } from "@/domain/supplied-reading";
import { normalizeDocumentText } from "@/domain/diff";
import type { FetchedDocumentSnapshot } from "@/worker/run-monitors";

function page(text: string) {
  const normalized = normalizeDocumentText(text);
  return {
    versionId: "supplied-test",
    canonicalUrl: "https://example.com/terms",
    title: "Terms",
    normalizedText: normalized.normalizedText,
    sha256: normalized.sha256,
    observedAt: "2026-12-18T12:00:00.000Z",
  };
}

function snapshot(
  text: string,
  html = `<main>${text}</main>`,
): FetchedDocumentSnapshot {
  return {
    httpStatus: 200,
    finalUrl: "https://example.com/terms",
    rawHtml: html,
    extractedText: text,
    provenance: "live_raw_html",
  };
}

describe("a page the visitor brought", () => {
  it("states a refund only from a full sentence and ignores a bare word", () => {
    const findings = analyzeSuppliedPages([
      page(
        [
          "Refund",
          "",
          "You can request a refund within 14 days of payment only if the service has not been used.",
          "",
          "The Plus plan is 10 EUR per month.",
          "The Plus plan is 120 EUR per year.",
        ].join("\n"),
      ),
    ]);
    const refund = findings.find((item) => item.questionId === "refund");
    const price = findings.find((item) => item.questionId === "price");
    expect(refund?.summary).toEqual({
      kind: "refund_window",
      days: 14,
      from: "payment",
      onlyIfUnused: true,
    });
    expect(refund?.evidence.some((item) => item.excerpt === "Refund")).toBe(
      false,
    );
    expect(price?.presentation).toBe("passages_only");
    expect(price?.summary).toBeNull();
    expect(price?.evidence.map((item) => item.excerpt).join(" ")).toMatch(
      /10 EUR/,
    );
    expect(price?.evidence.map((item) => item.excerpt).join(" ")).toMatch(
      /120 EUR/,
    );
  });

  it("keeps a no-refund sentence from being read as permission", () => {
    const findings = analyzeSuppliedPages([
      page("All sales are non-refundable."),
    ]);
    expect(
      findings.find((item) => item.questionId === "refund")?.summary,
    ).toEqual({
      kind: "no_refund",
    });
  });

  it("fetches only after a confirmed call and stops at four reads per browser or address", async () => {
    resetReadingLimits();
    const store = memoryReadingStore();
    let calls = 0;
    const read = async () => {
      calls += 1;
      return snapshot(
        "The subscription renews automatically each year. You can request a refund within 7 days of payment only if the service has not been used.",
        `<a href="https://example.com/privacy">Privacy</a>`,
      );
    };
    const saved = await collectSuppliedReading({
      holderId: "browser-a",
      ipHash: "net-a",
      rawUrl: "https://example.com/terms",
      now: new Date("2026-12-18T12:00:00.000Z"),
      read,
      store,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(calls).toBeGreaterThan(0);
    expect(
      saved.reading.findings.find((item) => item.questionId === "renewal")
        ?.summary,
    ).toEqual({
      kind: "renews",
    });
    expect(await store.load("browser-b", saved.reading.id)).toBeNull();
    expect(await store.load("browser-a", saved.reading.id)).not.toBeNull();
    expect(
      await collectSuppliedReading({
        holderId: "browser-a",
        ipHash: "net-a",
        rawUrl: "http://127.0.0.1/secret",
        now: new Date("2026-12-18T12:01:00.000Z"),
        read,
        store,
      }),
    ).toEqual({ ok: false, error: "invalid_url" });
    const results = [];
    for (let i = 0; i < 5; i += 1) {
      results.push(
        await collectSuppliedReading({
          holderId: "browser-c",
          ipHash: "net-c",
          rawUrl: "https://example.com/terms",
          now: new Date("2026-12-18T12:00:00.000Z"),
          read,
          store,
        }),
      );
    }
    expect(results.filter((item) => item.ok)).toHaveLength(4);
    expect(results[4]).toEqual({ ok: false, error: "limited" });
    const sharedAddress = await collectSuppliedReading({
      holderId: "browser-d",
      ipHash: "net-c",
      rawUrl: "https://example.com/terms",
      now: new Date("2026-12-18T12:02:00.000Z"),
      read,
      store,
    });
    expect(sharedAddress).toEqual({ ok: false, error: "limited" });
  });
});

describe("evidence before interpretation", () => {
  it.each([
    ["renewal", "This subscription does not renew automatically."],
    ["renewal", "L’abonnement ne se renouvelle pas automatiquement."],
    ["renewal", "Will the subscription renew automatically?"],
    ["renewal", "Automatic renewal is an option, only if enabled."],
    [
      "renewal",
      "The subscription renews automatically. Our subscription does not renew automatically.",
    ],
    ["refund", "You cannot request a refund within 14 days of purchase."],
    [
      "refund",
      "A refund is available within 7 days only if you reside in Canada.",
    ],
    ["refund", "Approved refunds will be processed within 5 days."],
    ["refund", "Le remboursement sera traité sous 3 jours."],
    ["price", "The plan does not cost 20 EUR per month."],
    ["price", "The monthly price is 10 EUR, billed annually."],
    ["price", "Our plan costs 1,200 EUR per year."],
  ])("shows the passage without overpromising on %s — %s", (key, text) => {
    const finding = analyzeSuppliedPages([page(text)]).find(
      (f) => f.questionId === key,
    );
    expect(finding?.summary).toBeNull();
    expect(finding?.presentation).toBe("passages_only");
    expect(finding?.evidence.length).toBeGreaterThan(0);
  });

  it.each([
    [
      "renewal",
      "The subscription renews automatically. This does not apply if you live in the EU.",
    ],
    [
      "refund",
      "No refunds. However, defective goods are always eligible for a full refund.",
    ],
    [
      "refund",
      "You can request a refund within 21 days of purchase. A valid receipt is required.",
    ],
    [
      "refund",
      "Vous pouvez demander un remboursement dans les 14 jours après le paiement. Un justificatif est obligatoire.",
    ],
    ["refund", "No refunds. Except for users on the Premium plan."],
    [
      "price",
      "Le tarif est de 12 € par mois. Facturation annuelle uniquement.",
    ],
    ["price", "Billed annually. 10 EUR per month."],
    ["refund", "Aucun remboursement. Sauf si la loi de votre pays le prévoit."],
  ])(
    "keeps adjacent restrictions in the original quote for %s",
    (topic, text) => {
      const finding = analyzeSuppliedPages([page(text)]).find(
        (f) => f.questionId === topic,
      );
      expect(finding).toMatchObject({
        summary: null,
        presentation: "passages_only",
      });
      expect(finding?.evidence[0]?.excerpt).toBe(text);
    },
  );
  it("recognizes a complete French refusal of a refund", () => {
    const finding = analyzeSuppliedPages([
      page("Les achats ne sont pas remboursables."),
    ]).find((f) => f.questionId === "refund");
    expect(finding?.summary).toEqual({ kind: "no_refund" });
  });

  it("never truncates a price or omits the evidence supporting it", () => {
    const price = "Our plan costs 1 200 EUR per year.";
    const finding = analyzeSuppliedPages([
      page("Card fee 3 EUR. One-time fee 5 EUR. Late fee 4 EUR. " + price),
    ]).find((f) => f.questionId === "price");
    expect(finding?.summary).toMatchObject({
      kind: "price",
      currency: "EUR",
      amount: "1200",
      period: "year",
    });
    expect(finding?.evidence.map((e) => e.excerpt)).toContain(price);
    expect(finding?.evidence.length).toBeLessThanOrEqual(3);
  });

  it("shows conditions only when stated, including in French", () => {
    const findings = analyzeSuppliedPages([
      page(
        "Le forfait coûte 12,50 € par mois. Votre abonnement se renouvelle automatiquement chaque année. Vous pouvez demander un remboursement dans les 7 jours suivant le paiement seulement si le service n’a pas été utilisé.",
      ),
    ]);
    expect(
      findings.find((f) => f.questionId === "price")?.summary,
    ).toMatchObject({ amount: "12.50", period: "month" });
    expect(
      findings.find((f) => f.questionId === "renewal")?.summary?.kind,
    ).toBe("renews");
    expect(
      findings.find((f) => f.questionId === "refund")?.summary,
    ).toMatchObject({ days: 7, onlyIfUnused: true });
  });

  it("compares two genuine refund windows and preserves both quotes", () => {
    const findings = analyzeSuppliedPages([
      page(
        "You may request a refund within 7 days of purchase. You may request a refund within 30 days of purchase.",
      ),
    ]);
    const finding = findings.find((f) => f.questionId === "refund");
    expect(finding).toMatchObject({ state: "conflicting", summary: null });
    expect(finding?.evidence).toHaveLength(2);
  });
});

describe("reader boundaries", () => {
  const readPage = (
    read: (url: string) => Promise<FetchedDocumentSnapshot>,
    options: {
      extraUrls?: string[];
      regions?: ReadonlyMap<string, string>;
    } = {},
  ) =>
    collectSuppliedReading({
      holderId: "browser-test",
      ipHash: "local",
      rawUrl: "https://example.com/fr/terms",
      now: new Date("2026-12-18T13:00:00Z"),
      read,
      store: memoryReadingStore(),
      reserve: () => true,
      ...options,
    });

  it("reads the heading and visible clauses, ignoring navigation prices, script links and alternate translations", async () => {
    const body = `<html lang="fr"><head><title>Exemple · Texte</title></head>
      <nav>La boutique <p>99 EUR par mois.</p><a href="/en/terms">English</a></nav>
      <script>const demo='<a href="/legal-script">Mentions</a>'</script>
      <main><h1>Tarifs &amp; délais</h1>
      <div hidden>17 EUR par mois.</div>
      <div style="display: none">No refunds.</div>
      <p style="color:black; visibility:hidden !important;">The plan is 24 EUR per month.</p>
      <p>Le forfait coûte <b>12,50&nbsp;€</b> par mois.</p>
      <p>Votre abonnement se renouvelle automatiquement chaque année.</p></main>
      <footer><a href="/fr/privacy">Confidentialité</a><a href="https://different.example/terms">Autres</a></footer></html>`;
    const seen: string[] = [];
    const result = await readPage(async (url) => {
      seen.push(url);
      return {
        ...snapshot(
          "La boutique 99 EUR par mois. Le forfait coûte 12,50 € par mois.",
          body,
        ),
        finalUrl: url,
      };
    });
    expect(seen).toEqual([
      "https://example.com/fr/terms",
      "https://example.com/fr/privacy",
    ]);
    if (!result.ok) throw new Error(result.error);
    expect(result.reading.pages[0]?.title).toBe("Tarifs & délais");
    const price = result.reading.findings.find((f) => f.questionId === "price");
    expect(price?.summary).toMatchObject({ amount: "12.50", currency: "EUR" });
    expect(price?.evidence[0]?.language).toBe("fr");
    expect(result.reading.pages[0]?.normalizedText).not.toMatch(
      /(99|17|24) EUR|No refunds/,
    );
  });

  it("keeps selected pages separate by market and shows the second even when the first is gone", async () => {
    const seen: string[] = [];
    const urls = [
      "https://example.com/fr/terms",
      "https://example.com/ca/terms",
      "https://example.com/us/terms",
    ];
    const result = await readPage(
      async (url) => {
        seen.push(url);
        const text = url.includes("/ca/")
          ? "You can request a refund within 7 days of purchase."
          : "You can request a refund within 30 days of purchase.";
        return {
          ...snapshot(
            "This policy applies to all customers billed online. " + text,
          ),
          finalUrl: url,
          httpStatus: seen.length === 1 ? 404 : 200,
        };
      },
      {
        extraUrls: urls.slice(1),
        regions: new Map(urls.map((u, i) => [u, ["FR", "CA", "US"][i] ?? ""])),
      },
    );
    expect(seen).toEqual(urls);
    if (!result.ok) throw new Error(result.error);
    expect(result.reading.pages[0]).toMatchObject({
      quality: "source_unavailable",
      normalizedText: "",
    });
    expect(result.reading.findings).toEqual([]);
    const groups = groupedFindings(result.reading);
    expect(groups.map((g) => g.region)).toEqual(["FR", "CA", "US"]);
    expect(groups[0]?.findings).toEqual([]);
    expect(
      groups[1]?.findings.find((f) => f.questionId === "refund")?.summary,
    ).toMatchObject({ days: 7 });
    expect(
      groups[2]?.findings.find((f) => f.questionId === "refund")?.summary,
    ).toMatchObject({ days: 30 });
  });

  it("does not use an analysis or document handle from a tampered saved row", async () => {
    const result = await readPage(async (url) => ({
      ...snapshot(
        "These conditions apply to online customers. The subscription renews automatically each year.",
      ),
      finalUrl: url,
    }));
    if (!result.ok) throw new Error(result.error);
    const { id, createdAt, pages } = result.reading;
    const row = {
      id,
      createdAt,
      pagesJson: pages,
      findingsJson: [{ summary: { kind: "no_refund" } }],
    };
    expect(readingFromRow("user", row)?.findings).toEqual(
      result.reading.findings,
    );
    for (const change of [
      { canonicalUrl: "http://localhost" },
      { versionId: "different" },
      { normalizedText: "All sales are non-refundable." },
      { quality: "unknown" },
    ]) {
      expect(
        readingFromRow("user", {
          ...row,
          pagesJson: [{ ...pages[0], ...change }],
        }),
      ).toBeNull();
    }
  });
});

it("prioritizes concrete uses after a long introduction, including negative statements", () => {
  const use = "Nous ne vendons pas vos données.";
  const items = analyzeSuppliedPages([
    page("This policy explains how we use personal data. ".repeat(15) + use),
  ]);
  for (const topic of ["data-collected", "recipients"]) {
    expect(
      items.find((f) => f.questionId === topic)?.evidence[0]?.excerpt,
    ).toBe(use);
  }
});

it("ranks concrete purposes above a landing slogan and preserves the exact X wording", async () => {
  const slogan = "We use your data to make ‎>x<‎ better";
  const advertising =
    "We use your information to provide our advertising and sponsored content services subject to your settings, which helps make ads on X more relevant to you.";
  const training =
    "We may use the information we collect and publicly available information to help train our machine learning or artificial intelligence models for the purposes outlined in this policy.";
  const url = "https://x.com/en/privacy";
  const result = await collectSuppliedReading({
    holderId: "x",
    ipHash: "x",
    now: new Date(),
    rawUrl: "https://x.com/",
    extraUrls: [url],
    store: memoryReadingStore(),
    reserve: () => true,
    question: "data-collected",
    read: async (target) => {
      const body =
        target === url
          ? [slogan, advertising, training].join("\n")
          : "We use your information to provide our services. ".repeat(5);
      return {
        ...snapshot(
          body,
          `<main><h1>${target === url ? "‎>x<‎ Privacy Policy" : "Happening now."}</h1><p>${body}</p></main>`,
        ),
        finalUrl: target,
      };
    },
  });
  if (!result.ok) throw new Error("Expected a reading");
  expect(result.reading.pages.map((p) => p.title)).toEqual([
    "X",
    "X · Privacy Policy",
  ]);
  const item = result.reading.findings.find(
    (f) => f.questionId === "data-collected",
  );
  expect(item?.summary).toEqual({
    kind: "data_uses",
    uses: ["advertising", "training"],
  });
  expect(item?.evidence.map((e) => e.excerpt)).toEqual([advertising, training]);
  for (const text of [
    slogan,
    training.replace("may use", "may not use"),
    training + " Only if you opt in.",
  ]) {
    const finding = analyzeSuppliedPages([
      { ...page(text), canonicalUrl: url },
    ]).find((f) => f.questionId === "data-collected");
    expect(finding?.summary).toBeNull();
    if (text === slogan) expect(finding?.evidence).toEqual([]);
  }
  expect(
    analyzeSuppliedPages([page(training)]).find(
      (f) => f.questionId === "data-collected",
    )?.summary,
  ).toBeNull();
});

it.each([
  [
    "Vous pouvez demander un remboursement dans les 3 jours après le paiement.",
    "after payment",
    "après le paiement",
  ],
  [
    "You can request a refund within 14 days of purchase.",
    "after purchase",
    "après l’achat",
  ],
])("preserves the starting event in both languages for %s", (body, en, fr) => {
  const item = analyzeSuppliedPages([page(body)]).find(
    (f) => f.questionId === "refund",
  );
  if (!item) throw Error("Missing refund finding");
  expect(suppliedLead(item, "fr")).toContain(fr);
  expect(suppliedLead(item, "en")).toContain(en);
  expect(
    analyzeSuppliedPages(
      [page(body)],
      "Can I get a refund without a receipt?",
    ).find((f) => f.questionId === "refund")?.summary,
  ).toBeNull();
});

it.each([
  [
    "Who receives my personal data?",
    "recipients",
    "We share your personal data with delivery companies only to deliver orders.",
  ],
  [
    "Avec qui partagez-vous mes données ?",
    "recipients",
    "Nous partageons vos données personnelles avec les transporteurs uniquement pour livrer vos commandes.",
  ],
  [
    "Puis-je me rétracter ?",
    "custom",
    "Vous pouvez exercer votre droit de rétractation dans les 14 jours suivant la commande.",
  ],
  [
    "Can I withdraw from my contract?",
    "custom",
    "You may exercise your right of withdrawal within 14 days of placing the order.",
  ],
])("preserves the exact restriction for %s", (prompt, id, clause) => {
  const source = page(
    "The following conditions apply to all orders.\n" + clause,
  );
  const finding = analyzeSuppliedPages([source], prompt).find(
    (x) => x.questionId === id,
  );
  expect(finding?.evidence.map((e) => e.excerpt)).toEqual([clause]);
  expect(finding?.summary).toBeFalsy();
});
it.each([
  [
    "Que reste-t-il après la suppression de mon compte ?",
    [
      "Dès la suppression, nous effaçons votre profil de la base active.",
      "Les documents partagés peuvent subsister pour les autres abonnés.",
      "Une suppression dans la base active peut donc précéder la disparition des copies de sauvegarde.",
    ],
  ],
  [
    "What remains after I delete my account?",
    [
      "When you confirm deletion, we remove your profile from the live database.",
      "Public documents and shared comparisons can remain available to other subscribers.",
      "A record may disappear from the active database before it disappears from backups.",
    ],
  ],
])("prioritizes different consequences for %s", (prompt, clauses) => {
  const source = page(
    [
      "Inactivity alone does not close an account.",
      "L’inactivité seule ne ferme pas le compte.",
      ...clauses,
    ].join("\n"),
  );
  const finding = analyzeSuppliedPages([source], prompt).find(
    (x) => x.questionId === "close-account",
  );
  expect(finding?.evidence.map((e) => e.excerpt)).toEqual(clauses);
});

it.each([
  [
    "Can I withdraw from my contract?",
    "custom",
    "You have a right to withdraw consent for all marketing activities.",
  ],
  [
    "Who receives my personal data?",
    "recipients",
    "Our systems send information to your browser.",
  ],
])("avoids unrelated evidence for %s", (prompt, id, text) => {
  expect(
    analyzeSuppliedPages([page(text)], prompt).find((x) => x.questionId === id)
      ?.evidence,
  ).toEqual([]);
});
it.each([
  "Your personal data is shared with delivery companies only for shipping.",
  "Vos données personnelles sont transmises aux transporteurs uniquement pour la livraison.",
])("keeps passive sharing clauses intact", (clause) => {
  const finding = analyzeSuppliedPages(
    [page(clause)],
    "Who receives my personal data?",
  ).find((x) => x.questionId === "recipients");
  expect(finding?.evidence.map((x) => x.excerpt)).toEqual([clause]);
});
