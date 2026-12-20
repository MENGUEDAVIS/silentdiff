import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ReadingContextFields } from "@/components/ReadingContextFields";
import { parseProfile, personalize } from "@/application/reading-profile";
import { emptyProfile, type ReadingProfile } from "@/domain/reading-profile";
import { requestedScope } from "@/domain/reading-scope";

const profile: ReadingProfile = {
  country: "CM",
  activity: "business",
  services: ["example.org"],
  concerns: ["refund"],
};
it("uses only the chosen country and activity and gives explicit facts priority", () => {
  const result = personalize(
    "How long do you keep my personal data?",
    profile,
    "en",
  );
  expect(result).toContain("Cameroon");
  expect(result).toContain("Small business");
  expect(result).not.toMatch(/example|refund/iu);
  for (const [locale, text] of [
    ["fr", "Au Sénégal, puis-je résilier mon compte personnel ?"],
    ["en", "How can I close my individual account in France?"],
  ] as const)
    expect(personalize(text, profile, locale)).toBe(text);
  expect(
    requestedScope(personalize("Combien ça coûte ?", profile, "fr")).areas,
  ).toEqual(["CM"]);
  expect(personalize("My question", emptyProfile, "en")).toBe("My question");
});
it("rejects addresses, paths, private hosts, malformed options and unknown fields", () => {
  for (const item of [
    "john@example.org",
    "example.org/terms",
    "example.local",
    "127.0.0.1",
    "example.org?key=secret",
  ])
    expect(parseProfile({ ...profile, services: [item] })).toBeUndefined();
  for (const patch of [
    { country: "XX" },
    { activity: "admin" },
    { concerns: ["arbitrary"] },
    { userId: "other" },
  ])
    expect(parseProfile({ ...profile, ...patch })).toBeUndefined();
  expect(
    parseProfile({ ...profile, services: ["www.Example.org", "example.org"] }),
  ).toEqual(profile);
});

it.each(["fr", "en"] as const)(
  "preselects only the saved country and shows no personal fields to guests (%s)",
  (locale) => {
    vi.stubGlobal("React", React);
    try {
      const fields = (profile?: ReadingProfile) =>
        renderToStaticMarkup(
          React.createElement(ReadingContextFields, { locale, profile }),
        );
      expect(fields()).toBe("");
      expect(fields(emptyProfile)).toBe("");
      const html = fields(profile);
      const inputs = html.match(/<input[^>]+>/gu) ?? [];
      const country = inputs.find((field) =>
        field.includes('name="readingCountry"'),
      );
      const activity = inputs.find((field) =>
        field.includes('name="readingProfile"'),
      );
      expect(country).toContain("checked");
      expect(country).toContain('value="CM"');
      expect(activity).toBeDefined();
      expect(activity).not.toContain("checked");
      expect(html).not.toMatch(/example.org|refund/u);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);
