import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, afterEach, expect, vi } from "vitest";
import Compare from "@/app/[locale]/before-you-agree/compare/page";
import { moneyGuide } from "@/i18n/mobile-money";
import { mobileMoneySources } from "@/data/mobile-money";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Cameroon Mobile Money guidance", () => {
  it("keeps the same situations, providers and primary references in both languages", () => {
    const references = (guide: ReturnType<typeof moneyGuide>) =>
      guide.cases.map((situation) => ({
        id: situation.id,
        sources: [situation.orange, situation.mtn, ...situation.related].map(
          (item) => item && [item.href, item.checked],
        ),
      }));
    const french = references(moneyGuide("fr"));
    expect(french).toEqual(references(moneyGuide("en")));
    expect(new Set(french.map((x) => x.id)).size).toEqual(10);
    expect(french.find((x) => x.id === "card")?.sources).toEqual([
      [mobileMoneySources.card, "2026-12-25"],
      null,
    ]);
  });
  it.each(["fr", "en"] as const)(
    "shows traceable, provider-specific guidance without collecting details in %s",
    async (locale) => {
      vi.stubGlobal("React", React);
      vi.stubEnv("ENABLE_BEFORE_YOU_AGREE", "true");
      const html = renderToStaticMarkup(
        await Compare({ params: Promise.resolve({ locale }) }),
      );
      const guide = moneyGuide(locale);
      expect(html).toContain(locale === "fr" ? "/fr/cameroun" : "/en/cameroon");
      expect(html).toContain(
        locale === "fr" ? "Copier le modèle" : "Copy template",
      );
      expect(html).not.toMatch(/<(?:input|textarea|form)\b/);
      expect(html.match(/<summary>/gu)).toHaveLength(guide.cases.length);
      for (const item of guide.cases) {
        expect(html).toContain(item.title);
        expect(html).toContain(item.action);
        expect(html).toContain(item.evidence);
        for (const source of [item.orange, item.mtn, ...item.related]) {
          if (!source) continue;
          expect(Object.values(mobileMoneySources)).toContain(source.href);
          expect(html).toContain(
            'href="' + source.href + '" target="_blank" rel="noreferrer"',
          );
          expect(html).toContain('dateTime="' + source.checked + '"');
        }
      }
      const close = guide.cases.find((item) => item.id === "close");
      expect(close?.mtn?.text).toContain("30");
      expect(close?.orange.text).not.toContain("30");
      expect(close?.mtn?.href).toBe(mobileMoneySources.momo);
      expect(close?.orange.href).toBe(mobileMoneySources.termsFr);
      const transfer = guide.cases.find((item) => item.id === "transfer");
      expect(transfer?.orange.text).toContain("72");
      expect(transfer?.mtn?.text).not.toContain("72");
      expect(
        guide.cases.find((item) => item.id === "access")?.mtn?.text,
      ).toContain("24");
    },
  );
  it("preserves the existing reading feature gate", async () => {
    vi.stubEnv("ENABLE_BEFORE_YOU_AGREE", "false");
    await expect(
      Compare({ params: Promise.resolve({ locale: "fr" }) }),
    ).rejects.toThrow("404");
  });
});
