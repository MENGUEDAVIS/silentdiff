import { it, expect } from "vitest";
import { researchDestination } from "@/domain/research-destination";
const source = "https://example.org/privacy";
it("keeps the final document URL when a provider moves a public legal page", () => {
  for (const target of [
    source + "/",
    "https://www.example.org/privacy",
    "https://example.org/privacy-policy",
  ])
    expect(researchDestination(source, target)).toBe(target);
});
it.each([
  "https://other.org/privacy",
  "https://example.org/login",
  "https://example.org/privacy?account=123",
  "https://example.org/fr/cm/privacy",
  "http://example.org/privacy",
])("excludes changes of authority or scope %s", (target) =>
  expect(researchDestination(source, target)).toBeUndefined(),
);
it.each(["en-ca", "ca", "en/ca"])(
  "keeps territorial scope %s when considering a redirect",
  (market) => {
    expect(
      researchDestination("https://example.org/" + market + "/privacy", source),
    ).toBeUndefined();
  },
);
