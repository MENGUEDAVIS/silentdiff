import { expect, it } from "vitest";
import { mobileCatalogue } from "@/application/mobile-catalogue";
import { inventoryLimit } from "@/domain/footprint";
import { GET } from "@/app/api/public/catalogue/route";
it("rejects personalised catalogue queries before accessing the database", async () => {
  expect(
    (
      await GET(
        new Request(
          "https://silentdiff.example/api/public/catalogue?service=sample",
        ),
      )
    ).status,
  ).toBe(400);
});
it("exports only public product metadata, keeping document versions and aliases", async () => {
  const result = await mobileCatalogue({
    publicVersions: async (refs) =>
      refs.map(({ url }) => ({
        url,
        sha256: "a".repeat(64),
        captured: new Date("2026-01-01T00:00:00Z"),
        quote: "excluded",
        matches: true,
        recent: true,
      })),
  });
  expect(result.inventoryLimit).toEqual(inventoryLimit);
  expect(result.services.length).toBeGreaterThan(20);
  expect(result.services.find((s) => s.id === "mtn.cm")?.aliases).toContain(
    "MTN Cameroun",
  );
  expect(new Set(result.services.map((s) => s.id)).size).toBe(
    result.services.length,
  );
  for (const service of result.services) {
    expect(service.documents[0]?.version?.sha256).toBe("a".repeat(64));
    expect(service).not.toHaveProperty("finding");
    for (const doc of service.documents)
      expect(new URL(doc.url).protocol).toBe("https:");
  }
  expect(JSON.stringify(result)).not.toContain("excluded");
});
