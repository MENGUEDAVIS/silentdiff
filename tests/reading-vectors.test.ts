import { expect, it } from "vitest";
import { loadConfig } from "@/config";
import { testDatabaseUrl } from "@/config/test-database";
import { createDbPool } from "@/db/pool";
import { rankReadingVectors } from "@/db/reading-vectors";
import { embedReading } from "@/adapters/reading-embeddings";

it("requires an absolute local socket path and leaves vector ranking opt-in", () => {
  expect(loadConfig({}).readingEmbeddingSocket).toBeUndefined();
  for (const invalid of [
    "relative.sock",
    "https://example.org/query",
    "/tmp/pipes\n.sock",
  ])
    expect(() => loadConfig({ BYA_EMBEDDING_SOCKET: invalid })).toThrow();
  expect(
    loadConfig({ BYA_EMBEDDING_SOCKET: "/private/e5.sock" })
      .readingEmbeddingSocket,
  ).toBe("/private/e5.sock");
});
it("returns an error if the encoder is missing", async () => {
  await expect(
    embedReading("/no-such-directory/e5.sock", ["query", "passage"]),
  ).rejects.toThrow();
});
const db = testDatabaseUrl();
const socket = loadConfig().readingEmbeddingSocket;
it.skipIf(!db || !socket)(
  "ranks the right passage using real local E5 and pgvector without mixing requests",
  async () => {
    if (!db || !socket) throw new Error("Missing test services");
    const pool = createDbPool(db);
    try {
      const payment =
        "We use personal information to process and settle payments.";
      const closing = "You can permanently delete your account in settings.";
      const results = await Promise.all([
        rankReadingVectors(pool, socket, "Can I delete my account?", [
          payment,
          closing,
        ]),
        rankReadingVectors(pool, socket, "How do you process my payments?", [
          payment,
          closing,
        ]),
      ]);
      expect(results).toEqual([
        [1, 0],
        [0, 1],
      ]);
    } finally {
      await pool.end();
    }
  },
);
