import { describe, expect, it, vi } from "vitest";
import { ByokChangeExplainer } from "@/adapters/ai-explainer";
import { listWaybackHistory } from "@/adapters/wayback";
import { computeDeterministicDiff } from "@/domain/diff";
import { UnsafeUrlError } from "@/domain/url";
import { loadVerifiedFixture } from "@/fixtures/registry";

describe("AWS Bedrock Bearer Token (AWS_BEARER_TOKEN_BEDROCK) Converse API", () => {
  it("calls Bedrock Converse API with Bearer token and verifies returned span citations", async () => {
    const v1 = loadVerifiedFixture("northstar-pricing-v1");
    const v2 = loadVerifiedFixture("northstar-pricing-v2");
    const diff = computeDeterministicDiff(v1.content, v2.content);

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          output: {
            message: {
              content: [
                {
                  text: JSON.stringify({
                    summary: "Starter seat price increased from $9 to $19.",
                    potentialImpact: "medium",
                    claims: [
                      {
                        title: "Seat price update",
                        detail: "Starter moved from $9 to $19 per seat.",
                        oldQuote: "$9 per seat per month",
                        newQuote: "$19 per seat per month",
                      },
                    ],
                    uncertainties: ["Effective date unknown."],
                    recommendedReview: "Inspect pricing page directly.",
                    language: "en",
                  }),
                },
              ],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const explainer = new ByokChangeExplainer({
      provider: "bedrock",
      model: "amazon.nova-lite-v1:0",
      awsRegion: "us-east-1",
      awsBearerTokenBedrock: "bedrock-test-bearer-token",
      fetchImpl: mockFetch,
    });

    const result = await explainer.explain({
      oldText: v1.content,
      newText: v2.content,
      diff,
      language: "en",
      documentTitle: "Pricing",
      sourceUrl: v2.sourceUrl,
    });

    expect(result.analysisStatus).toBe("completed");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] ?? [];
    expect(url).toBe(
      "https://bedrock-runtime.us-east-1.amazonaws.com/model/amazon.nova-lite-v1%3A0/converse",
    );
    expect((init?.headers as Record<string, string>)?.Authorization).toBe(
      "Bearer bedrock-test-bearer-token",
    );
  });
});

describe("Wayback Machine CDX adapter", () => {
  it("parses historical CDX captures and labels them explicitly as wayback_archive", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify([
          ["timestamp", "original", "mimetype", "statuscode", "digest"],
          [
            "20260815120000",
            "https://stripe.com/pricing",
            "text/html",
            "200",
            "ABC123DIGEST",
          ],
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const history = await listWaybackHistory({
      rawUrl: "https://stripe.com/pricing",
      limit: 3,
      fetchImpl: mockFetch,
    });

    expect(history).toHaveLength(1);
    expect(history[0]).toEqual({
      source: "wayback_archive",
      timestamp: "20260815120000",
      capturedAtUtc: "2026-08-15T12:00:00Z",
      originalUrl: "https://stripe.com/pricing",
      archiveUrl:
        "https://web.archive.org/web/20260815120000id_/https://stripe.com/pricing",
      mimeType: "text/html",
      waybackDigest: "ABC123DIGEST",
    });
  });

  it("rejects private/SSRF URLs before calling Wayback Machine", async () => {
    const mockFetch = vi.fn<typeof fetch>();
    await expect(
      listWaybackHistory({
        rawUrl: "https://169.254.169.254/latest/meta-data/",
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow(UnsafeUrlError);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
