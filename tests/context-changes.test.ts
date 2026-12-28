import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContextChangeReader } from "@/adapters/changes-context-dev";
import { loadConfig } from "@/config";
import { loadVerifiedFixture } from "@/fixtures/registry";

const lookup = vi.hoisted(() => vi.fn());
vi.mock("node:dns/promises", () => ({ lookup }));
const source = {
  id: "test-document",
  canonicalUrl: "https://example.com/terms",
};
const v1 = loadVerifiedFixture("northstar-pricing-v1");

function signal(diff: string | null) {
  return {
    changes: {
      requested: true,
      success: true,
      data: {
        status: "changed",
        contentHash: v1.sha256,
        previousScrapeAt: v1.observedAtUtc,
        diff,
      },
    },
  };
}

function reader(body: unknown, credits = "1") {
  const settle = vi.fn(async () => {});
  const reserveRequest = vi.fn(async () => settle);
  const fetchImpl = vi.fn<typeof fetch>(async () =>
    Response.json(body, { headers: { "x-credits-used": credits } }),
  );
  return {
    reader: new ContextChangeReader({
      apiKey: "test",
      reserveRequest,
      fetchImpl,
    }),
    settle,
    reserveRequest,
    fetchImpl,
  };
}

describe("Context.dev change detection", () => {
  beforeEach(() => {
    lookup
      .mockReset()
      .mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  });

  it("requires an explicit literal flag", () => {
    expect(loadConfig({}).flags.enableContextChanges).toBe(false);
    expect(
      loadConfig({ ENABLE_CONTEXT_CHANGES: "true" }).flags.enableContextChanges,
    ).toBe(true);
    expect(() => loadConfig({ ENABLE_CONTEXT_CHANGES: "yes" })).toThrow();
  });

  it("compares only content, isolates streams by source and discards provider text", async () => {
    const client = reader(
      signal("- prior wording\n+ modified wording\n+ new clause"),
    );
    const result = await client.reader.check(source);
    expect(result).toEqual({
      status: "changed",
      contentHash: v1.sha256,
      previousScrapeAt: v1.observedAtUtc,
      lines: { added: 2, removed: 1 },
    });
    expect(client.settle).toHaveBeenCalledExactlyOnceWith(1);
    await client.reader.check(source);
    await client.reader.check({ ...source, id: "a-different-instance" });
    const ids = client.fetchImpl.mock.calls.map(([url, init]) => {
      expect(url).toBe("https://api.context.dev/v1/web/scrape");
      expect(init).toMatchObject({ redirect: "error", method: "POST" });
      const request = JSON.parse(String(init?.body));
      expect(request).toEqual({
        url: source.canonicalUrl,
        formats: { changes: true },
        changesParams: {
          streamId: expect.stringMatching(/^sd-[a-f0-9]{32}$/),
          diff: true,
          compareBy: ["content"],
        },
        sharedParams: { mainContentOnly: true },
      });
      return request.changesParams.streamId;
    });
    expect(ids[0]).toBe(ids[1]);
    expect(ids[0]).not.toBe(ids[2]);
    expect(client.reserveRequest).toHaveBeenCalledTimes(3);
  });
  it.each([null, "no valid diff", "+ a\n".repeat(401)])(
    "works without a usable line diff %#",
    async (diff) => {
      expect(await reader(signal(diff)).reader.check(source)).toMatchObject({
        status: "changed",
        lines: null,
      });
    },
  );

  it("requires safe DNS and approved spending before sending any request", async () => {
    const client = reader(signal(null));
    lookup.mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);
    await expect(client.reader.check(source)).rejects.toMatchObject({
      code: "URL_PRIVATE_IP_FORBIDDEN",
    });
    expect(client.reserveRequest).not.toHaveBeenCalled();
    client.reserveRequest.mockRejectedValueOnce(new Error("no credits"));
    await expect(client.reader.check(source)).rejects.toThrow("no credits");
    expect(client.fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    [404, "1", 1],
    [404, "0", 0],
    [404, null, null],
    [429, null, 0],
    [429, "invalid", null],
    [500, "1", 1],
    [500, "9007199254740992", null],
  ] as const)(
    "accounts for HTTP %i with usage %s before rejecting the page",
    async (status, header, expected) => {
      const client = reader(signal(null));
      client.fetchImpl.mockResolvedValueOnce(
        new Response(null, {
          status,
          headers: header === null ? undefined : { "x-credits-used": header },
        }),
      );
      await expect(client.reader.check(source)).rejects.toMatchObject({
        message: expect.stringContaining("HTTP " + status),
        creditsUsed: expected ?? 0,
      });
      if (expected === null) expect(client.settle).not.toHaveBeenCalled();
      else expect(client.settle).toHaveBeenCalledExactlyOnceWith(expected);
    },
  );

  it.each(["1", "0", null, "invalid"])(
    "honours a receipt %s even when the payload is unreadable",
    async (header) => {
      const client = reader(signal(null));
      client.fetchImpl.mockResolvedValueOnce(
        new Response("synthetic-private-body", {
          headers: header === null ? undefined : { "x-credits-used": header },
        }),
      );
      await expect(client.reader.check(source)).rejects.toMatchObject({
        message: "Context.dev response could not be read.",
      });
      if (header === "1" || header === "0")
        expect(client.settle).toHaveBeenCalledExactlyOnceWith(Number(header));
      else expect(client.settle).not.toHaveBeenCalled();
      expect(client.fetchImpl).toHaveBeenCalledOnce();
    },
  );

  it("propagates settlement failure after a stream interruption without retrying", async () => {
    const client = reader(signal(null));
    const stream = new ReadableStream({
      start(controller) {
        controller.error(new Error("synthetic interruption"));
      },
    });
    client.fetchImpl.mockResolvedValueOnce(
      new Response(stream, { headers: { "x-credits-used": "1" } }),
    );
    client.settle.mockRejectedValueOnce(new Error("ledger unavailable"));
    await expect(client.reader.check(source)).rejects.toThrow(
      "ledger unavailable",
    );
    expect(client.settle).toHaveBeenCalledExactlyOnceWith(1);
    expect(client.fetchImpl).toHaveBeenCalledOnce();
  });

  it("keeps contradictory receipts unresolved", async () => {
    const client = reader(
      { ...signal(null), key_metadata: { credits_consumed: 0 } },
      "1",
    );
    await expect(client.reader.check(source)).rejects.toThrow("usage metadata");
    expect(client.settle).not.toHaveBeenCalled();
  });

  it("keeps an uncertain reservation and rejects malformed responses even when charged", async () => {
    const unknown = reader(signal(null), "unknown");
    await expect(unknown.reader.check(source)).rejects.toThrow("usage");
    expect(unknown.settle).not.toHaveBeenCalled();
    const failed = reader({ changes: { success: false } });
    await expect(failed.reader.check(source)).rejects.toThrow("signal");
    expect(failed.settle).toHaveBeenCalledExactlyOnceWith(1);
  });
});
