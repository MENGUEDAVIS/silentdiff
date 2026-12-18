import { expect, it } from "vitest";
import { ByokChangeExplainer } from "@/adapters/ai-explainer";
import { renderChangeAlertEmail } from "@/adapters/email";
import { computeDeterministicDiff } from "@/domain/diff";

const params = {
  to: "reader@example.com",
  notificationKey: "change:one",
  companyName: "Northstar",
  documentTitle: "Terms",
  summary: "Check the new billing terms.",
  viewUrl: "https://silentdiff.example/en/app/changes/one",
  unsubscribeUrl: "https://silentdiff.example/api/unsubscribe?token=example",
  sourceUrl: "https://northstar.example/terms",
  detectedAt: "2026-01-05T12:34:00Z",
  locale: "en",
} as const;

it("makes room for a late financial change in both the email and the bounded AI input", async () => {
  const oldText = "Old label\nTerms\nThe fee is $8 per seat.";
  const newText = [
    ...Array.from({ length: 80 }, (_, n) => "New label " + n),
    "Terms",
    "The fee is $16 per seat.",
  ].join("\n");
  const diff = computeDeterministicDiff(oldText, newText);
  const message = renderChangeAlertEmail({ ...params, diff });
  for (const body of [message.text, message.html]) {
    expect(body).toContain("$8 per seat");
    expect(body).toContain("$16 per seat");
    expect(body).toContain("12:34 UTC");
    expect(body).toContain(params.viewUrl);
    expect(body).toContain(params.unsubscribeUrl);
    expect(body).not.toContain("Estimated impact");
  }
  let prompt = "";
  const ai = new ByokChangeExplainer({
    provider: "bedrock",
    callModel: async (input) => {
      prompt = input;
      return "{}";
    },
  });
  await ai.explain({ ...params, language: "en", oldText, newText, diff });
  expect(prompt).toContain("$16 per seat");
});

it("uses the original line numbers and crops near the relevant passage without pairing unrelated edits", () => {
  const clause =
    "Notice. ".repeat(120) + "Les données sont conservées pendant 90 jours.";
  const diff = computeDeterministicDiff("Titre", "Titre\n\n" + clause);
  const message = renderChangeAlertEmail({ ...params, diff, locale: "fr" });
  for (const body of [message.text, message.html]) {
    expect(body).toContain("Ajout · ligne 3");
    expect(body).toContain("90 jours");
    expect(body).not.toContain("Retrait ·");
    expect(body).not.toContain("Notice. ".repeat(50));
  }
});

it("keeps text, reviewer notes and publisher HTML inert and labels AI estimates", () => {
  const diff = computeDeterministicDiff(
    "Rates",
    "Rates\nFee <script>alert(1)</script>",
  );
  const message = renderChangeAlertEmail({
    ...params,
    diff,
    review: {
      potentialImpact: "high",
      recommendedReview: "Compare the <plans>.",
    },
  });
  expect(message.text).toContain("Estimated impact");
  expect(message.text).toContain("High");
  expect(message.text).toContain("Compare the <plans>.");
  expect(message.html).toContain("Compare the &lt;plans&gt;.");
  expect(message.html).not.toContain("<script>");
  expect(message.html).not.toContain("<pre");
  expect(message.html).toContain("&lt;script&gt;");
});

it("keeps the full clause when it fits and omits an unknown impact estimate", () => {
  const clause =
    "Existing terms. ".repeat(17) + "Refunds are available within 14 days.";
  const diff = computeDeterministicDiff("Terms", "Terms\n" + clause);
  const message = renderChangeAlertEmail({
    ...params,
    diff,
    review: {
      potentialImpact: "unknown",
      recommendedReview: "Read the refund conditions.",
    },
  });
  for (const body of [message.text, message.html]) {
    expect(body).toContain(clause);
    expect(body).toContain("Read the refund conditions.");
    expect(body).not.toContain("Estimated impact");
    expect(body).not.toContain("Removed ·");
  }
});

it("centers long rewrites on the actual difference and handles long digit strings", () => {
  const prefix = "Retention. " + "The policy applies to customers. ".repeat(34);
  const diff = computeDeterministicDiff(
    prefix + "30 days.",
    prefix + "180 days.",
  );
  const message = renderChangeAlertEmail({ ...params, diff });
  expect(message.text).toContain("30 days.");
  expect(message.text).toContain("180 days.");
  const long = computeDeterministicDiff("", "9".repeat(25_000));
  expect(
    renderChangeAlertEmail({ ...params, diff: long }).text.length,
  ).toBeLessThan(1000);
});

it("does not imply a change on identical text or relay a model-supplied contact instruction", async () => {
  const oldText = "Records are kept for 30 days.",
    newText = "Records are kept for 90 days.";
  const ai = new ByokChangeExplainer({
    provider: "bedrock",
    callModel: async () =>
      JSON.stringify({
        language: "en",
        summary: "The retention period changed.",
        potentialImpact: "high",
        recommendedReview: "Visit account.example.org immediately.",
        claims: [
          {
            title: "Retention",
            detail: "New period.",
            oldQuote: "30 days",
            newQuote: "90 days",
          },
        ],
        uncertainties: [],
      }),
  });
  const explain = (text: string) =>
    ai.explain({
      ...params,
      language: "en",
      oldText,
      newText: text,
      diff: computeDeterministicDiff(oldText, text),
    });
  expect((await explain(oldText)).summary).toContain("No text changes");
  expect((await explain(newText)).analysisStatus).toBe(
    "fallback_deterministic",
  );
});
