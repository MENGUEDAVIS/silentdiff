import { it, expect, vi } from "vitest";
import { countryHint } from "@/application/country-hint";
import { loadConfig } from "@/config";
import { cameroonAnnouncementPreview } from "@/adapters/email";

const via = (value: string) => new Headers({ "x-forwarded-for": value });
it("resolves country locally for both IP families and uses the last hop", () => {
  expect(countryHint(via("41.202.219.1"), true, "")).toBe("CM");
  expect(countryHint(via("41.202.219.1, 8.8.8.8"), true, undefined)).toBe("US");
  expect(countryHint(via("2001:4860:4860::8888"), true, "")).toBe("US");
});
it("skips lookup for a declared country, untrusted deployments and nonpublic addresses", () => {
  const resolve = vi.fn();
  countryHint(via("41.202.219.1"), true, "CA", resolve);
  countryHint(via("41.202.219.1"), false, "", resolve);
  for (const addr of ["::1", "10.0.0.1", "unknown", ""])
    countryHint(via(addr), true, "", resolve);
  expect(resolve).not.toHaveBeenCalled();
  expect(loadConfig({ NODE_ENV: "test" }).enableCountryHint).toBe(false);
  expect(() => loadConfig({ ENABLE_COUNTRY_HINT: "yes" })).toThrow();
});
it.each(["en", "fr"] as const)(
  "renders only public guide and profile links in %s",
  (locale) => {
    const { html } = cameroonAnnouncementPreview(locale, "https://example.org");
    expect(html).toContain("https://example.org/" + locale + "/app");
    expect(html).toContain(
      "https://example.org/" + locale + "/before-you-agree/compare",
    );
  },
);
