import { describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import { resolvePublicDocument } from "@/adapters/public-document";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";

const network = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: network.lookup }));
vi.mock("node:https", () => ({ request: network.request }));

describe("Public document captures", () => {
  it("checks every DNS answer before connecting", async () => {
    network.lookup.mockResolvedValueOnce([
      { address: "93.184.216.34", family: 4 },
      { address: "fd00::1", family: 6 },
    ]);
    await expect(
      resolvePublicDocument("https://company.example/pricing"),
    ).rejects.toMatchObject({ code: "URL_PRIVATE_IP_FORBIDDEN" });
  });

  it("reads gzip policies but rejects corrupt or oversized decoded responses", async () => {
    async function capture(body: Buffer) {
      network.lookup.mockResolvedValueOnce([
        { address: "93.184.216.34", family: 4 },
      ]);
      network.request.mockImplementationOnce((_url, _options, respond) => ({
        on: vi.fn(),
        end: () =>
          respond(
            Object.assign(Readable.from([body]), {
              statusCode: 200,
              complete: true,
              headers: {
                "content-type": "text/html",
                "content-encoding": "gzip",
              },
            }),
          ),
      }));
      return fetchPublicDocumentSafely("https://company.example/terms");
    }
    const result = await capture(
      gzipSync("<main>Conditions d’utilisation</main>"),
    );
    expect(result.httpStatus).toBe(200);
    expect(result.extractedText).toBe("Conditions d’utilisation");
    expect((await capture(Buffer.from("truncated"))).httpStatus).toBeNull();
    const large = gzipSync(Buffer.alloc(4 * 1024 * 1024 + 1));
    expect((await capture(large)).httpStatus).toBeNull();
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
