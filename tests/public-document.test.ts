import { beforeEach, describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import { resolvePublicDocument } from "@/adapters/public-document";
import { readPublicHtml } from "@/adapters/public-html";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";

const network = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: network.lookup }));
vi.mock("node:https", () => ({ request: network.request }));

describe("Public document captures", () => {
  it("reads WhatsApp's pre-rendered wrapper but excludes hidden clauses", () => {
    const html =
      '<body><div style="visibility: hidden"><div id="content-wrapper"><h1>Privacy Policy</h1><p>We collect your number.</p><div style="visibility: hidden">Other policy.</div></div></div></body>';
    const { body } = readPublicHtml(
      html,
      "https://www.whatsapp.com/legal/privacy-policy",
    );
    expect(body).toContain("We collect your number.");
    expect(body).not.toContain("Other policy.");
    expect(
      readPublicHtml(
        html,
        "https://www.whatsapp.com.example.org/legal/privacy-policy",
      ).body,
    ).toBe("");
  });
  it("prefers the current terms and policy over archives and regional alternatives", () => {
    const { links } = readPublicHtml(
      [
        "/privacy",
        "/legal/privacy-policy/revisions",
        "/legal/terms-of-service-eea",
        "/legal/terms-of-service-uk",
        "/legal/privacy-policy?lang=id",
        "/legal/",
        "/legal/terms-of-service",
        "/legal/privacy-policy",
      ]
        .map((path) => `<a href="${path}">Link</a>`)
        .join(""),
      "https://example.org/",
    );
    expect(links).toEqual([
      "https://example.org/legal/terms-of-service",
      "https://example.org/legal/privacy-policy",
    ]);
  });
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("rechecks DNS after a dropped connection and limits retries to one", async () => {
    const url = "https://example.org/";
    const reset = Object.assign(new Error("reset"), { code: "ECONNRESET" });
    network.lookup
      .mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }])
      .mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);
    network.request.mockImplementationOnce(() => {
      throw reset;
    });
    await expect(fetchPublicDocumentSafely(url)).rejects.toMatchObject({
      code: "URL_PRIVATE_IP_FORBIDDEN",
    });
    expect(network.request).toHaveBeenCalledOnce();
    network.lookup
      .mockClear()
      .mockRejectedValueOnce(reset)
      .mockRejectedValueOnce(reset);
    expect((await fetchPublicDocumentSafely(url)).httpStatus).toBeNull();
    expect(network.lookup).toHaveBeenCalledTimes(2);
  });

  it("aborts a slow DNS lookup without attempting a connection", async () => {
    network.lookup.mockReturnValueOnce(new Promise<never>(() => {}));
    const cancel = new AbortController();
    const result = fetchPublicDocumentSafely("https://example.org/", {
      signal: cancel.signal,
    });
    cancel.abort();
    expect(await result).toMatchObject({ httpStatus: null, rawHtml: "" });
    expect(network.request).not.toHaveBeenCalled();
  });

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
  it("checks an administrative pause at each redirect before contacting that page", async () => {
    const first = "https://company.example/pricing";
    const paused = "https://company.example/v2/pricing";
    const allowUrl = vi.fn(async (url: string) => url !== paused);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.redirect(paused, 302));
    await expect(
      fetchPublicDocumentSafely(first, { allowUrl, fetchImpl }),
    ).rejects.toMatchObject({ code: "URL_UNAVAILABLE" });
    expect(allowUrl.mock.calls).toEqual([[first], [paused]]);
    expect(fetchImpl).toHaveBeenCalledOnce();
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
