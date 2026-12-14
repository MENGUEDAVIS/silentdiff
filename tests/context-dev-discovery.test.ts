import { describe, expect, it, vi } from "vitest";
import { ContextDevDiscoveryProvider } from "@/adapters/discovery-context-dev";

function jsonResponse(body: unknown, creditsUsed: number): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "X-Credits-Used": String(creditsUsed),
    },
  });
}

describe("Context.dev document discovery", () => {
  it("searches first and accepts relevant official subdomain results only", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          results: [
            {
              title: "Career Plans and Pricing",
              url: "https://premium.linkedin.com/careers/compare-plans",
              snippet: "Compare LinkedIn Premium plans and pricing.",
            },
            {
              title: "Unrelated pricing page",
              url: "https://linkedin-pricing.example.com/plans",
              snippet: "Pricing plans.",
            },
          ],
        },
        1,
      ),
    );
    const provider = new ContextDevDiscoveryProvider({
      apiKey: "test-key",
      fetchImpl,
    });

    const result = await provider.discover({
      domain: "linkedin.com",
      categories: ["pricing"],
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      "https://api.context.dev/v1/web/search",
    );
    expect(result.creditsUsed).toBe(1);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      title: "Career Plans and Pricing",
      category: "pricing",
      officialUrl: "https://premium.linkedin.com/careers/compare-plans",
    });
  });

  it("looks up missing CGU even if pricing was already found", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ results: [{ url: "https://example.org/pricing" }] }, 1),
      )
      .mockResolvedValueOnce(jsonResponse({ results: [] }, 1))
      .mockResolvedValueOnce(
        jsonResponse(
          {
            urls: [
              "https://example.org/fr/conditions-generales-d-utilisation",
              "https://example.org/fr/cgu",
              "https://example.org/fr/conditions-d-utilisation",
              "https://other.example/cgu",
              "https://example.org/termsheet",
              "https://example.org/prices",
            ],
          },
          1,
        ),
      );
    const provider = new ContextDevDiscoveryProvider({
      apiKey: "test-key",
      fetchImpl,
    });
    const result = await provider.discover({
      domain: "example.org",
      categories: ["pricing", "tos"],
    });
    expect(result.creditsUsed).toBe(3);
    expect(result.candidates.map((candidate) => candidate.officialUrl)).toEqual(
      [
        "https://example.org/pricing",
        "https://example.org/fr/conditions-generales-d-utilisation",
        "https://example.org/fr/cgu",
        "https://example.org/fr/conditions-d-utilisation",
      ],
    );
  });

  it("keeps terms visible when six pricing results precede them", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            results: Array.from({ length: 6 }, (_, i) => ({
              url: `https://example.org/pricing/${i}`,
            })),
          },
          1,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            results: [
              {
                title: "Glossary of financial terms",
                url: "https://example.org/glossary",
              },
            ],
          },
          1,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({ urls: ["https://example.org/cgu"] }, 1),
      );
    const provider = new ContextDevDiscoveryProvider({
      apiKey: "test",
      fetchImpl,
    });
    const result = await provider.discover({
      domain: "example.org",
      categories: ["pricing", "tos"],
    });
    expect(result.candidates).toHaveLength(6);
    expect(result.candidates.at(-1)?.officialUrl).toBe(
      "https://example.org/cgu",
    );
  });

  it("can return partial results if the optional lookup is unavailable, while failing closed on settlement errors", async () => {
    const denied = Object.assign(new Error("Budget reached"), {
      code: "BUDGET_EXCEEDED",
    });
    const search = (fail: "reserve" | "settle" | "http") => {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          jsonResponse(
            { results: [{ url: "https://example.org/pricing" }] },
            1,
          ),
        )
        .mockResolvedValueOnce(jsonResponse({ results: [] }, 1))
        .mockResolvedValueOnce(
          fail === "http"
            ? new Response(null, { status: 429 })
            : jsonResponse({ urls: [] }, 1),
        );
      let calls = 0;
      const provider = new ContextDevDiscoveryProvider({
        apiKey: "test",
        fetchImpl,
        reserveRequest: async () => {
          if (++calls === 3 && fail === "reserve") throw denied;
          return async () => {
            if (calls === 3 && fail === "settle") throw denied;
          };
        },
      });
      return provider.discover({
        domain: "example.org",
        categories: ["pricing", "tos"],
      });
    };
    for (const failure of ["reserve", "http"] as const)
      expect(await search(failure)).toMatchObject({
        partial: true,
        creditsUsed: 2,
        candidates: [{ category: "pricing" }],
      });
    await expect(search("settle")).rejects.toBe(denied);
  });

  it("does not charge for a map when both searches match a single policy", async () => {
    const provider = new ContextDevDiscoveryProvider({
      apiKey: "test",
      fetchImpl: async () =>
        jsonResponse(
          { results: [{ url: "https://example.org/pricing/terms" }] },
          1,
        ),
    });
    const result = await provider.discover({
      domain: "example.org",
      categories: ["pricing", "tos"],
    });
    expect(result.candidates).toHaveLength(1);
    expect(result.creditsUsed).toBe(2);
  });

  it("uses web-map only when web-search returns no acceptable candidate", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ results: [] }, 1))
      .mockResolvedValueOnce(
        jsonResponse(
          {
            urls: [
              {
                url: "https://premium.linkedin.com/careers/compare-plans",
                title: "Plans and Pricing",
              },
              {
                url: "https://linkedin-pricing.example.com/plans",
                title: "Plans and Pricing",
              },
              {
                url: "https://www.linkedin.com/legal/user-agreement",
                title: "User Agreement",
              },
            ],
          },
          1,
        ),
      );
    const provider = new ContextDevDiscoveryProvider({
      apiKey: "test-key",
      fetchImpl,
    });

    const result = await provider.discover({
      domain: "linkedin.com",
      categories: ["pricing"],
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.creditsUsed).toBe(2);
    expect(result.candidates.map((candidate) => candidate.officialUrl)).toEqual(
      ["https://premium.linkedin.com/careers/compare-plans"],
    );
  });

  it("infers a direct URL's title and category from page metadata", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          metadata: {
            title: "LinkedIn User Agreement",
            description: "Terms for LinkedIn members.",
          },
          markdown: { success: true, data: "# LinkedIn User Agreement" },
        },
        1,
      ),
    );
    const provider = new ContextDevDiscoveryProvider({
      apiKey: "test-key",
      fetchImpl,
    });

    const result = await provider.discoverDirect(
      "https://www.linkedin.com/legal/user-agreement",
    );

    expect(result.creditsUsed).toBe(1);
    expect(result.candidate).toMatchObject({
      title: "LinkedIn User Agreement",
      category: "tos",
      officialUrl: "https://www.linkedin.com/legal/user-agreement",
    });
  });

  it("rejects off-topic hits and settles each exchange even when the fallback fails", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            results: [
              {
                title: "Our team",
                url: "https://acme.example/jobs",
                description: "Hiring now",
              },
            ],
          },
          1,
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const charged: number[] = [];
    const reserveRequest = vi.fn(async () => async (credits: number) => {
      charged.push(credits);
    });
    const provider = new ContextDevDiscoveryProvider({
      apiKey: "test",
      reserveRequest,
      fetchImpl,
    });
    await expect(
      provider.discover({ domain: "acme.example", categories: ["pricing"] }),
    ).rejects.toThrow("503");
    expect(reserveRequest).toHaveBeenCalledTimes(2);
    expect(charged).toEqual([1, 0]);
  });
  it("does not call the provider without a reservation", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const provider = new ContextDevDiscoveryProvider({
      apiKey: "test",
      fetchImpl,
      reserveRequest: async () => {
        throw new Error("Cap reached");
      },
    });
    await expect(
      provider.discoverDirect("https://acme.example/terms"),
    ).rejects.toThrow("Cap reached");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("keeps the reservation when usage is unknown", async () => {
    const settle = vi.fn();
    const provider = new ContextDevDiscoveryProvider({
      apiKey: "test",
      fetchImpl: async () => Response.json({ results: [] }),
      reserveRequest: async () => settle,
    });
    await expect(
      provider.discover({ domain: "acme.example", categories: ["pricing"] }),
    ).rejects.toThrow("usage metadata");
    expect(settle).not.toHaveBeenCalled();
  });
});
