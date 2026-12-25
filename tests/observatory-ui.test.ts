import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cameroon } from "@/data/cameroon";
import { ObservationList } from "@/components/ObservationList";
import { authDestination } from "@/application/auth-destination";
import { observatoryPath } from "@/domain/observatory-path";
import { publicUrls } from "@/app/public-metadata";
import type { Observation } from "@/application/observatory";

describe("Cameroon public observatory", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("preserves only a known public alert intent for the correct language", () => {
    expect(publicUrls("https://example.org", "/cameroon")).toEqual({
      en: "https://example.org/en/cameroon",
      fr: "https://example.org/fr/cameroun",
    });
    expect(
      authDestination("/fr/cameroun?alert=momo&email=hidden#private", "fr"),
    ).toBe("/fr/cameroun?alert=momo");
    expect(authDestination("/fr/cameroun?alert=unlisted", "fr")).toBeNull();
    expect(
      authDestination("/fr/cameroun?alert=momo&alert=mtn", "fr"),
    ).toBeNull();
    expect(authDestination("/fr/cameroun?alert=om", "en")).toBeNull();
    expect(authDestination("/en/cameroon", "en")).toBe("/en/cameroon");
  });
  it.each(["fr", "en"] as const)(
    "shows public sources and reviewed changes with optional signup in %s",
    (locale) => {
      const row: Observation = {
        id: "om",
        checked: "2026-12-24T12:00:00Z",
        change: { date: "2026-12-23T10:00:00Z", text: "Published observation" },
        subscribed: false,
        failed: false,
        paused: false,
      };
      const html = renderToStaticMarkup(
        createElement(ObservationList, {
          locale,
          rows: [row],
          signedIn: false,
          reading: true,
          available: true,
        }),
      );
      for (const source of cameroon)
        expect(html).toContain(`href="${source.url}"`);
      expect(html).toContain("Published observation");

      expect(html).toContain(
        locale === "fr" ? "Dernière lecture réussie" : "Last successful check",
      );
      expect(html).toContain(
        locale === "fr" ? "Suivi non confirmé" : "Monitoring unconfirmed",
      );
      expect(html).toContain(
        `/${locale}/login?mode=register&amp;next=${encodeURIComponent(observatoryPath(locale, "om"))}`,
      );
      expect(html).toContain(
        `/${locale}/login?next=${encodeURIComponent(observatoryPath(locale, "om"))}`,
      );
      expect(html).not.toContain(
        encodeURIComponent(observatoryPath(locale, "momo")),
      );
    },
  );
  it("does not offer unavailable alerts and keeps opt-out for paused subscriptions", () => {
    const row: Observation = {
      id: "momo",
      checked: "2026-12-24T12:00:00Z",
      change: null,
      subscribed: false,
      failed: true,
      paused: false,
    };
    const render = (rows: Observation[]) =>
      renderToStaticMarkup(
        createElement(ObservationList, {
          locale: "en",
          rows,
          signedIn: true,
          available: true,
          reading: false,
        }),
      );
    const html = render([
      row,
      { ...row, id: "card", checked: null, failed: false },
    ]);
    expect(html).toContain("Latest check could not be confirmed");
    expect(html).toContain("No successful check recorded yet");
    expect(html).not.toContain("Get email alerts");
    expect(html).not.toContain("before-you-agree");
    expect(render([{ ...row, paused: true, subscribed: true }])).toContain(
      "Stop these emails",
    );
  });
});
