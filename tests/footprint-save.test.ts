import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { testDatabaseUrl } from "@/config/test-database";
import { createDbPool } from "@/db/pool";
import { runMigrations } from "@/db/migrate";
import { PostgresRepository } from "@/db/repository";
import { footprintCatalogue } from "@/application/footprint";
import { POST, PUT, DELETE } from "@/app/api/app/footprint/route";

const origin = "https://silentdiff.example";
const database = testDatabaseUrl();
const runtime = vi.hoisted(() => ({ repo: vi.fn(), user: vi.fn() }));
vi.mock("@/db/runtime", () => ({ getRuntimePostgresRepository: runtime.repo }));
vi.mock("@/application/request-session", () => ({
  requestSession: runtime.user,
  sessionCookie: async (request: Request) => request.headers.get("cookie"),
}));
it.skipIf(!database)(
  "isolates confirmed product sets, rejects stale tabs and never changes subscriptions",
  async () => {
    if (!database) throw Error("Missing test database");
    const admin = createDbPool(database);
    const schema = "sd_" + randomUUID().replaceAll("-", "");
    try {
      await admin.query("CREATE SCHEMA " + schema);
    } finally {
      await admin.end();
    }
    const url = new URL(database);
    url.searchParams.set("options", "-csearch_path=" + schema);
    await runMigrations(url.href);
    const pool = createDbPool(url.href);
    try {
      vi.stubEnv("APP_BASE_URL", origin);
      vi.stubEnv("SILENTDIFF_DEMO_MODE", "false");
      vi.stubEnv("SESSION_SECRET", randomUUID());
      vi.stubEnv("DATABASE_URL", url.href);
      vi.stubEnv("CONTEXT_DEV_API_KEY", "unused-local-test");
      const repo = new PostgresRepository(pool);
      runtime.repo.mockReturnValue(repo);
      const first = await repo.createUser({
        email: randomUUID() + "@example.org",
        emailVerified: true,
      });
      const second = await repo.createUser({
        email: randomUUID() + "@example.org",
        emailVerified: true,
      });
      const request = (
        method: string,
        body?: unknown,
        binding = "",
        revision = "",
        cookie = first.id,
        source = origin,
      ) =>
        new Request(origin + "/api/app/footprint", {
          method,
          headers: {
            origin: source,
            cookie,
            "x-footprint-session": binding,
            "if-match": revision,
          },
          body: JSON.stringify(body),
        });
      expect((await POST(request("POST"))).status).toBe(401);
      runtime.user.mockResolvedValue({ userId: first.id, role: "user" });
      expect(
        (
          await POST(
            request(
              "POST",
              undefined,
              "",
              "",
              first.id,
              "https://other.example",
            ),
          )
        ).status,
      ).toBe(403);
      const res = await POST(request("POST"));
      expect(res.headers.get("Cache-Control")).toContain("no-store");
      const { binding, saved } = await res.json();
      expect(saved).toBeNull();
      const products = footprintCatalogue("fr")
        .slice(0, 28)
        .map((s) => s.id);
      const input = { products, confirmed: true, revision: null };
      for (const invalid of [
        { confirmed: false },
        { products: ["custom:private"] },
        { products: ["youtube.com", "youtube.com"] },
        { prompt: "unrelated" },
        { user: first.id },
        { products: [] },
      ]) {
        expect(
          (await PUT(request("PUT", { ...input, ...invalid }, binding))).status,
        ).toBe(400);
      }
      const pair = await Promise.all(
        [1, 2].map(() => PUT(request("PUT", input, binding))),
      );
      expect(pair.map((r) => r.status).sort()).toEqual([200, 409]);
      const entry = await repo.footprints.get(first.id);
      expect(entry?.products).toEqual(products);
      if (!entry) throw Error("Expected saved selection");
      runtime.user.mockResolvedValue({ userId: second.id, role: "user" });
      expect(
        (await PUT(request("PUT", input, binding, "", second.id))).status,
      ).toBe(409);
      expect(await repo.footprints.get(second.id)).toBeNull();
      expect(await repo.footprints.remove(second.id, entry.revision)).toBe(
        false,
      );
      runtime.user.mockResolvedValue({ userId: first.id, role: "user" });
      const updated = await PUT(
        request(
          "PUT",
          { ...input, products: ["youtube.com"], revision: entry.revision },
          binding,
        ),
      );
      expect(updated.status).toBe(200);
      expect(
        (await DELETE(request("DELETE", undefined, binding, entry.revision)))
          .status,
      ).toBe(409);
      expect(
        (
          await DELETE(
            request(
              "DELETE",
              undefined,
              binding,
              (await updated.json()).saved.revision,
            ),
          )
        ).status,
      ).toBe(204);
      expect(await repo.footprints.get(first.id)).toBeNull();
      expect(
        (await pool.query("SELECT 1 FROM user_subscriptions")).rows,
      ).toEqual([]);
      expect((await pool.query("SELECT 1 FROM regional_consent")).rows).toEqual(
        [],
      );
    } finally {
      vi.unstubAllEnvs();
      await pool.end();
    }
  },
);
