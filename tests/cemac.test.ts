import { it, expect, vi } from "vitest";
import { inCameroon, cameroon } from "@/data/cameroon";
import { locateRegulation, regulations } from "@/domain/cemac";
import { validateAndNormalizePublicUrl } from "@/domain/url";
import { shareablePolicy } from "@/domain/reading-library";

it("respects declared country and only uses inferred location when unset", () => {
  expect(inCameroon("CA", true)).toBe(false);
  expect(inCameroon("CM", false)).toBe(true);
  expect(inCameroon("", true)).toBe(true);
  expect(inCameroon("")).toBe(false);
  for (const c of cameroon) {
    expect(validateAndNormalizePublicUrl(c.url).canonicalUrl).toBe(c.url);
    expect(shareablePolicy(c.url)).toBe(true);
  }
});
it("rejects an unrelated instruction and caps institutional fallback reads", async () => {
  const read = vi.fn(
    async () =>
      "Instruction 012/2020 relative aux réclamations des bureaux d’information sur le crédit",
  );
  const search = vi.fn(async () => [
    "https://example.org/file.pdf",
    ...regulations.complaints.copies,
    ...[1, 2, 3, 4].map((i) => "https://www.beac.int/" + i + ".pdf"),
  ]);
  const rows = await locateRegulation("complaints", read, search);
  expect(rows).toHaveLength(4);
  expect(rows.every((r) => !r.matches && !r.url.includes("example.org"))).toBe(
    true,
  );
  expect(search).toHaveBeenCalledOnce();
});
it("stops after a possible match and propagates provider denial", async () => {
  const search = vi.fn(async () => []);
  const result = await locateRegulation(
    "complaints",
    async () =>
      "Règlement COBAC R-2020/06 relatif au traitement des réclamations des consommateurs de services financiers. Article 1. Article 5.",
    search,
  );
  expect(result).toMatchObject([{ matches: true }]);
  await expect(
    locateRegulation(
      "payments",
      async () => {
        throw new Error("Denied");
      },
      search,
    ),
  ).rejects.toThrow("Denied");
  expect(search).not.toHaveBeenCalled();
});
