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
});
