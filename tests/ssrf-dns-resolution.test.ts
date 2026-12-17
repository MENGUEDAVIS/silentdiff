import { describe, expect, it, vi } from "vitest";
import { UnsafeUrlError } from "@/domain/url";
import {
  fetchPublicDocumentSafely,
  type ResolveHostAddresses,
} from "@/worker/run-monitors";

function resolverFrom(
  table: Readonly<Record<string, readonly string[]>>,
): ResolveHostAddresses {
  return async (hostname) => table[hostname] ?? [];
}

describe("DNS-aware SSRF protection for live document fetches", () => {
  it("refuses a public-looking host that resolves to cloud metadata, without fetching", async () => {
    const fetchSpy = vi.fn<typeof fetch>();

    await expect(
      fetchPublicDocumentSafely("https://rebind.example/terms", {
        fetchImpl: fetchSpy,
        resolveHost: resolverFrom({ "rebind.example": ["169.254.169.254"] }),
      }),
    ).rejects.toMatchObject({ code: "URL_RESOLVES_TO_BLOCKED_IP" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses when any one of several resolved addresses is private", async () => {
    const fetchSpy = vi.fn<typeof fetch>();

    await expect(
      fetchPublicDocumentSafely("https://mixed.example/terms", {
        fetchImpl: fetchSpy,
        resolveHost: resolverFrom({
          "mixed.example": ["93.184.216.34", "::1"],
        }),
      }),
    ).rejects.toBeInstanceOf(UnsafeUrlError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses a redirect to a host that resolves to a private address", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "https://internal.example/admin" },
      }),
    );

    await expect(
      fetchPublicDocumentSafely("https://public.example/terms", {
        fetchImpl: fetchSpy,
        resolveHost: resolverFrom({
          "public.example": ["93.184.216.34"],
          "internal.example": ["10.0.0.5"],
        }),
      }),
    ).rejects.toMatchObject({ code: "URL_RESOLVES_TO_BLOCKED_IP" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("refuses a host that resolves to no address", async () => {
    await expect(
      fetchPublicDocumentSafely("https://empty.example/terms", {
        fetchImpl: vi.fn<typeof fetch>(),
        resolveHost: resolverFrom({}),
      }),
    ).rejects.toMatchObject({ code: "URL_UNRESOLVABLE_HOST" });
  });

  it("fetches a host whose addresses are all public", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("<html><body><p>Terms of Service</p></body></html>", {
        status: 200,
      }),
    );

    const snapshot = await fetchPublicDocumentSafely(
      "https://public.example/terms",
      {
        fetchImpl: fetchSpy,
        resolveHost: resolverFrom({
          "public.example": [
            "93.184.216.34",
            "2606:2800:220:1:248:1893:25c8:1946",
          ],
        }),
      },
    );

    expect(snapshot.httpStatus).toBe(200);
    expect(snapshot.extractedText).toBe("Terms of Service");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("skips DNS for public IP literals that the URL validator already checked", async () => {
    const resolveSpy = vi.fn<ResolveHostAddresses>();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    await fetchPublicDocumentSafely("https://8.8.8.8/", {
      fetchImpl: fetchSpy,
      resolveHost: resolveSpy,
    });

    expect(resolveSpy).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
