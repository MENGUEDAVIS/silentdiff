import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SilentTips } from "@/components/SilentTips";
import { tipQuestion } from "@/i18n/silent-tips";

describe("Silent Tips", () => {
  it.each(["fr", "en"] as const)(
    "routes %s readers to available tools only",
    (locale) => {
      const render = (workspace: boolean, readingEnabled: boolean) =>
        renderToStaticMarkup(
          React.createElement(SilentTips, {
            locale,
            workspace,
            readingEnabled,
          }),
        );
      expect(render(false, true)).toContain(
        `href="/${locale}/before-you-agree"`,
      );
      const fallback = render(true, false);
      expect(fallback).toContain(`href="/${locale}#explore"`);
      expect(fallback).not.toContain("before-you-agree");
      const workspace = render(true, true);
      expect(workspace).toContain(
        `href="/${locale}/app?tab=before-you-agree&amp;tip=delete"`,
      );
      expect(workspace).not.toContain("<form");
    },
  );
  it("only prefills editorial questions in the reading language", () => {
    expect(tipQuestion("fr", "export")).toMatch(/copie de mes données/);
    expect(tipQuestion("en", "export")).toMatch(/export a copy/);
    for (const invalid of [
      undefined,
      "arbitrary question?",
      ["delete"],
      "constructor",
    ]) {
      expect(tipQuestion("en", invalid)).toBeUndefined();
    }
  });
});
