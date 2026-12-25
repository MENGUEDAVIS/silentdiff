import { publicCheckup } from "@/application/footprint-evidence";
import { readingUrl, exactService } from "@/application/before-you-agree";
import { describe, it, expect, vi } from "vitest";
import { footprintCatalogue } from "@/application/footprint";
import {
  parseServices,
  searchServices,
  inventoryLimit,
} from "@/domain/footprint";
import { mobileMoneySources } from "@/data/mobile-money";

describe("private footprint", () => {
  const services = footprintCatalogue("fr");
  it("keeps product identities apart even on a shared domain", () => {
    const [a, b] = services;
    if (!a || !b) throw Error("expected two products");
    const products = [a, { ...b, domain: a.domain }];
    const input = [a.name, b.name, a.domain].join("\n");
    const { added } = parseServices(products, input, []);
    expect(added.map((s) => s.id)).toEqual([a.id, b.id, "custom:" + a.domain]);
    expect(added[2]?.documents).toEqual([]);
  });
  it("tolerates spelling in search only and strips private links, addresses and navigation", () => {
    expect(searchServices(services, "WhastApp")[0]?.domain).toBe(
      "whatsapp.com",
    );
    expect(searchServices(services, "Orange Senegal")[0]?.domain).toBe(
      "orange.sn",
    );
    const r = parseServices(
      services,
      "Compte Google\nSign in with Google\nhttps://example.org/private\na@example.org\n• WhastApp\nCafé & Co.\nX\nTwitter\nMTN Cameroun",
      [],
    );
    expect(r.ignored).toBe(4);
    expect(r.duplicates).toBe(1);
    expect(r.added.map((x) => x.id)).toEqual([
      "custom:whastapp",
      "custom:café & co.",
      "x.com",
      "mtn.cm",
    ]);
  });
  it("does not transfer publisher evidence to sibling products", () => {
    const r = parseServices(
      services,
      "Google Drive\nYouTube\nChatGPT\nOpenAI API\nOpenAI\nWhatsApp Business\nWhatsApp",
      [],
    );
    expect(r.added.map((s) => s.id)).toEqual([
      "drive.google.com",
      "youtube.com",
      "chatgpt.com",
      "custom:openai api",
      "openai.com",
      "custom:whatsapp business",
      "whatsapp.com",
    ]);
    expect(r.added[0]?.documents.map((d) => d.title)).toEqual([
      "Google Drive Terms of Service",
    ]);
    expect(
      r.added[2]?.documents.every((d) => d.title.includes("ChatGPT")),
    ).toBe(true);
  });
  it.each([131, 500, inventoryLimit + 1])(
    "reconciles overlapping blocks and checks every identity for %i names",
    (count) => {
      const names = Array.from({ length: count }, (_, i) =>
        i === 0 ? "YouTube" : "Service " + i,
      );
      const first = parseServices(services, names.slice(0, 85).join("\n"), []);
      const second = parseServices(
        services,
        names.slice(70).join("\n"),
        first.added,
      );
      expect(second.duplicates).toBe(15);
      expect(second.ignored).toBe(Math.max(0, count - inventoryLimit));
      expect([...first.added, ...second.added].map((s) => s.id)).toEqual(
        names
          .slice(0, inventoryLimit)
          .map((_, i) => (i === 0 ? "youtube.com" : "custom:service " + i)),
      );
    },
  );
  it.each(["fr", "en"] as const)(
    "provides stable catalogue identities and attributed evidence in %s",
    (locale) => {
      const catalogue = footprintCatalogue(locale);
      expect(catalogue.map((x) => x.id)).toEqual(services.map((x) => x.id));
      expect(new Set(catalogue.map((x) => x.id)).size).toBe(catalogue.length);
      const sources = catalogue.flatMap((s) =>
        s.finding ? [s.finding.url] : [],
      );
      expect(sources).toContain(mobileMoneySources.reverse);
      expect(sources).toContain(mobileMoneySources.fraud);
      for (const s of catalogue) {
        expect(parseServices(catalogue, s.name, []).added[0]?.id).toBe(s.id);
        for (const d of s.documents)
          expect(new URL(d.url).protocol).toBe("https:");
      }
    },
  );
});

it("preserves product scope in the question form", () => {
  const services = footprintCatalogue("fr");
  for (const service of services) {
    const input = service.readingName ?? service.name;
    expect(readingUrl(input) ?? exactService(input), service.id).toBeTruthy();
    if (
      [
        "chrome",
        "drive.google.com",
        "chatgpt.com",
        "claude.ai",
        "maps.google.com",
        "deepseek-api",
      ].includes(service.id)
    )
      expect(input).toBe(service.documents[0]?.url);
  }
});
it("keeps official links without restoring unsupported guidance when the library fails", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    const items = await publicCheckup("en", {
      publicVersions: async () => {
        throw Error("offline");
      },
    });
    expect(items.filter((s) => s.finding)).toEqual([]);
    expect(items.find((s) => s.id === "momo.africa")?.recheck).toBe(
      mobileMoneySources.reverse,
    );
    expect(warn).toHaveBeenCalledOnce();
  } finally {
    warn.mockRestore();
  }
});
