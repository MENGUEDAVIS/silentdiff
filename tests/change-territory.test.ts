import { describe, expect, it } from "vitest";
import {
  changeAreas,
  changeTerritory,
  classifyChangeAreas,
} from "@/domain/change-territory";
import { computeDeterministicDiff } from "@/domain/diff";
import {
  InMemoryBaselineStore,
  InMemorySubscriberDirectory,
  processObservedDocumentCapture,
} from "@/application/change-pipeline";
import { LocalEmailProvider } from "@/adapters/email";

describe("Change delivery by country", () => {
  it.each([
    ["Canada: Refunds take 5 days.", "CA", "CM"],
    ["Pour les utilisateurs au Cameroun, le délai est de 5 jours.", "CM", "FR"],
    ["For customers in the EEA: Refunds take 5 days.", "NO", "GB"],
    ["Union européenne — Remboursements sous 5 jours.", "FR", "NO"],
    ["Québec : 5 jours.", "CA", "BE"],
    ["California: 5 days.", "US", "CA"],
  ])("routes %s from both versions", (text, local, other) => {
    const diff = computeDeterministicDiff(text, text.replace("5", "7"));
    expect(changeTerritory(diff, local)).toBe("local");
    expect(changeTerritory(diff, other)).toBe("other");
    expect(changeTerritory(diff)).toBe("general");
    expect(changeTerritory(diff, "ZZ")).toBe("general");
    expect(changeTerritory(computeDeterministicDiff(text, ""), other)).toBe(
      "other",
    );
    expect(classifyChangeAreas(changeAreas(diff), local)).toBe("local");
  });
  it("recognizes a clause immediately under a stable country heading", () => {
    const diff = computeDeterministicDiff(
      "## Canada\nPrice $10",
      "## Canada\nPrice $15",
    );
    expect(changeAreas(diff)).toEqual(["CA"]);
  });
  it.each([
    ["Our headquarters are in France.", "Our headquarters are in Canada."],
    ["", "Your data is hosted in Canada."],
    ["", "For example, in Canada prices may change."],
    ["Examples\nCanada: $7", "Examples\nCanada: $8"],
    ["", "Canada: new service available worldwide."],
    ["", "Canada: $10\nFrance: $20"],
    ["", "Canada: $10\nNew worldwide conditions."],
    ["", "Canada: Refunds take 5 days. Prices also change."],
    ["Canada\n$10", "Canada\n$20\nWe collect your contacts."],
    ["Canada\nOur policy", "France\nOur policy"],
    ["$10", "Canada: $20"],
    ["", "Except for customers in Canada, the new fee applies."],
    ["", "Canada and France: new fees."],
    ["", "Georgia: new fees."],
    ["Canada\nPrivacy policy\n$10", "Canada\nPrivacy policy\n$15"],
  ])(
    "keeps unclear or mixed edits visible to everyone (%s, %s)",
    (from, to) => {
      expect(changeTerritory(computeDeterministicDiff(from, to), "CM")).toBe(
        "general",
      );
    },
  );
  it("sends regional alerts to matching and unspecified profiles independently of language", async () => {
    const subscriberDirectory = new InMemorySubscriberDirectory();
    const emailProvider = new LocalEmailProvider();
    const source = {
      sourceId: "territory",
      companyName: "Example",
      documentTitle: "Terms",
      sourceUrl: "https://example.org/terms",
    };
    const nowUtc = new Date("2026-12-01T12:00:00Z");
    subscriberDirectory.setSubscribers(
      source.sourceId,
      ["CA", "CM", undefined].map((country, i) => ({
        country,
        subscriptionId: "s" + i,
        userId: "u" + i,
        email: "subscriber" + i + "@example.org",
        alertLanguage: i === 1 ? "fr" : "en",
        emailAlertsEnabled: true,
        status: "active",
        expiresAtUtc: new Date("2027-01-01T00:00:00Z"),
      })),
    );
    const baselineStore = new InMemoryBaselineStore();
    const read = (amount: number) =>
      processObservedDocumentCapture({
        source,
        nowUtc,
        baselineStore,
        emailProvider,
        subscriberDirectory,
        rawHtml: "",
        httpStatus: 200,
        provenance: "live_raw_html",
        extractedText:
          "You may update your subscription or contact customer support at any time. These terms cover all service plans.\nCanada: The monthly price is $" +
          amount +
          ".",
      });
    expect((await read(10)).status).toBe("initialized_baseline");
    const result = await read(15);
    expect(result).toMatchObject({
      deliveryReport: {
        sent: 2,
        skipped: 1,
        failed: 0,
        items: expect.arrayContaining([
          expect.objectContaining({
            subscriptionId: "s1",
            skippedReason: "outside_territory",
          }),
        ]),
      },
    });
    expect(emailProvider.sent.map((m) => m.to)).toEqual([
      "subscriber0@example.org",
      "subscriber2@example.org",
    ]);
  });
});
