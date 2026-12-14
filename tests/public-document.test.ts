import { describe, expect, it, vi } from "vitest";
import { resolvePublicDocument } from "@/adapters/public-document";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";

vi.mock("node:dns/promises", () => ({
  lookup: async () => [
    { address: "93.184.216.34", family: 4 },
    { address: "fd00::1", family: 6 },
  ],
}));

describe("Public document captures", () => {
  it("checks every DNS answer before connecting", async () => {
    await expect(
      resolvePublicDocument("https://company.example/pricing"),
    ).rejects.toMatchObject({ code: "URL_PRIVATE_IP_FORBIDDEN" });
  });
  it("checks redirect targets before the next request", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.redirect("https://127.0.0.1/private", 302),
      );
    await expect(
      fetchPublicDocumentSafely("https://company.example/pricing", {
        fetchImpl,
      }),
    ).rejects.toMatchObject({ code: "URL_PRIVATE_IP_FORBIDDEN" });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
