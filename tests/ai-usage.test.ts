import { describe, expect, it, vi } from "vitest";
import { ByokChangeExplainer, converseBedrock } from "@/adapters/ai-explainer";
import { computeDeterministicDiff } from "@/domain/diff";
import { loadVerifiedFixture } from "@/fixtures/registry";

const oldText = loadVerifiedFixture("northstar-pricing-v1").content;
const newText = loadVerifiedFixture("northstar-pricing-v2").content;
const input = {
  oldText,
  newText,
  diff: computeDeterministicDiff(oldText, newText),
  documentTitle: "Pricing",
  sourceUrl: "https://example.org/pricing",
  language: "en",
} as const;
describe("provider usage accounting", () => {
  it.each([
    ["bedrock", { usage: { inputTokens: 78, outputTokens: 21 } }],
    ["anthropic", { usage: { input_tokens: 78, output_tokens: 21 } }],
    ["grok", { usage: { prompt_tokens: 78, completion_tokens: 21 } }],
    [
      "grok",
      {
        usage: {
          prompt_tokens: 78,
          completion_tokens: 14,
          completion_tokens_details: { reasoning_tokens: 7 },
          total_tokens: 99,
        },
      },
    ],
    [
      "grok",
      {
        usage: {
          prompt_tokens: 78,
          completion_tokens: 21,
          completion_tokens_details: { reasoning_tokens: 7 },
          total_tokens: 99,
        },
      },
    ],
    ["openai", { usage: { prompt_tokens: 78, completion_tokens: 21 } }],
    [
      "gemini",
      {
        usageMetadata: {
          promptTokenCount: 78,
          candidatesTokenCount: 16,
          thoughtsTokenCount: 5,
        },
      },
    ],
  ] as const)(
    "records %s usage once even when the explanation is invalid",
    async (provider, response) => {
      const onUsage = vi.fn();
      const ai = new ByokChangeExplainer({
        provider,
        model: "sample",
        apiKey: "mock",
        onUsage,
        fetchImpl: async () => Response.json(response),
      });
      expect((await ai.explain(input)).analysisStatus).toBe(
        "fallback_deterministic",
      );
      expect(onUsage).toHaveBeenCalledExactlyOnceWith({
        provider,
        model: "sample",
        inputTokens: 78,
        outputTokens: 21,
      });
    },
  );
  it("distinguishes missing or malformed counters from zero and preserves the Bedrock response", async () => {
    const onUsage = vi.fn();
    const answer = await converseBedrock({
      bearer: "mock",
      system: "test",
      userPrompt: "sample",
      signal: AbortSignal.timeout(1000),
      onUsage,
      fetchFn: async () =>
        Response.json({
          usage: { inputTokens: "90", outputTokens: 0 },
          output: { message: { content: [{ text: "answer" }] } },
        }),
    });
    expect(answer).toBe("answer");
    expect(onUsage).toHaveBeenCalledExactlyOnceWith({
      provider: "bedrock",
      model: "amazon.nova-lite-v1:0",
      inputTokens: null,
      outputTokens: 0,
    });
  });
  it("counts a failed network attempt but skips unchanged comparisons", async () => {
    const onUsage = vi.fn();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("disconnected"));
    const ai = new ByokChangeExplainer({
      provider: "grok",
      apiKey: "mock",
      model: "sample",
      onUsage,
      fetchImpl,
    });
    await ai.explain({
      ...input,
      newText: oldText,
      diff: computeDeterministicDiff(oldText, oldText),
    });
    expect(onUsage).not.toHaveBeenCalled();
    await ai.explain(input);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(onUsage).toHaveBeenCalledExactlyOnceWith({
      provider: "grok",
      model: "sample",
      inputTokens: null,
      outputTokens: null,
    });
  });
});
