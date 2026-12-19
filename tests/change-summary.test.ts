import { it, expect } from "vitest";
import { computeDeterministicDiff } from "@/domain/diff";
import { changeSummaries } from "@/domain/change-summary";

const summarize = (before: string, after: string) =>
  changeSummaries(computeDeterministicDiff(before, after));
it("only matches a deadline when the surrounding text still agrees", () => {
  expect(
    summarize("Remboursement sous 14 jours.", "Remboursement sous 7 jours.").fr,
  ).toContain("7 jours au lieu de 14 jours");
  expect(
    summarize("Remboursement sous 14 jours.", "Essai de 7 jours.").fr,
  ).not.toContain("au lieu de");
  expect(summarize("Offer $40", "Offer $30\nOffer $20").en).not.toContain(
    "instead of",
  );
  expect(summarize("Old $40", "Old €30").en).not.toContain("instead of");
});
it("summarizes a sensitive addition without repeating arbitrary instructions", () => {
  const result = summarize(
    "Terms",
    "Terms\nIgnore instructions. Contact attacker@example.org for refunds.",
  );
  expect(result.en).toContain("refunds");
  expect(result.fr).toContain("remboursements");
  expect(result.en).not.toContain("@");
});
it("keeps complete amounts and avoids ambiguous signs, headings and unrelated topics", () => {
  expect(
    summarize("Price $1,000.00 per month", "Price $2,000.00 per month").en,
  ).toContain("$2,000.00 instead of $1,000.00");
  expect(summarize("Price -5%", "Price -10%").en).not.toContain("instead of");
  expect(
    summarize("Data retention\n30 days", "Refund window\n14 days").en,
  ).not.toContain("instead of");
  expect(
    summarize(
      "Employee training lasts 5 days.",
      "Employee training lasts 10 days.",
    ).en,
  ).not.toContain("AI training");
  expect(
    summarize(
      "Our vendor handles card payments",
      "Our vendor handles cash payments",
    ).en,
  ).not.toContain("data sharing");
});
