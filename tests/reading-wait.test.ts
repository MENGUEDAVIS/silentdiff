import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi, beforeEach, afterEach } from "vitest";
import { LegalDecisions } from "@/components/LegalDecisions";
import { ReadingWait } from "@/components/ReadingWait";
beforeEach(() => {
  vi.stubGlobal("React", React);
});
afterEach(() => vi.unstubAllGlobals());
it.each([
  ["provider_error", "interrompue"],
  ["no_evidence", "trancher"],
  ["budget", "limite"],
  ["review_rejected", "relecture"],
] as const)("distinguishes %s from a missing plan", (reason, label) => {
  const markup = renderToStaticMarkup(
    React.createElement(LegalDecisions, {
      locale: "fr",
      items: [{ reason, language: "fr", general: false }],
    }),
  );
  expect(markup).toContain(label);
});
it.each(["fr", "en"] as const)(
  "shows a tip without estimating a completion percentage in %s",
  (locale) => {
    const html = renderToStaticMarkup(
      React.createElement(ReadingWait, { locale }),
    );
    expect(html).toContain("Silent Tips");
    expect(html).toContain(locale === "fr" ? "Conseil suivant" : "Next tip");
    expect(html).toContain("<progress");
    expect(html).not.toContain("value=");
  },
);
it("distinguishes undocumented eligibility from exclusion and unavailable sources", () => {
  const view = (incomplete: boolean) =>
    renderToStaticMarkup(
      React.createElement(LegalDecisions, {
        locale: "fr",
        prompt: "Suis-je éligible à la monétisation ?",
        items: [
          {
            coverage: "not_specified",
            language: "fr",
            general: false,
            incomplete,
          },
        ],
      }),
    );
  expect(view(false)).toContain("liste des pays admis");
  expect(view(true)).not.toContain("Non précisé");
  expect(view(true)).toContain("interrompue");
});
