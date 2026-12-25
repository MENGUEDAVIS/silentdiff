import { randomUUID } from "node:crypto";
import { it, describe, expect, vi, afterEach } from "vitest";
import { suggestionSchema } from "@/application/suggestions";
import { inboxSchema } from "@/domain/suggestions";
import { POST } from "@/app/api/suggestions/route";
import { GET, PATCH } from "@/app/api/admin/suggestions/route";
import { testDatabaseUrl } from "@/config/test-database";
import { createDbPool } from "@/db/pool";
import { runMigrations } from "@/db/migrate";
import { SuggestionStore } from "@/db/suggestions";
import { cameroon } from "@/data/cameroon";

const persist = vi.hoisted(() => vi.fn());
vi.mock("@/db/runtime", () => ({
  getRuntimePostgresRepository: () => ({ suggestions: { submit: persist } }),
}));

const proposal = {
  kind: "company",
  country: "CM",
  name: "Énergie de quartier",
};
const origin = "http://localhost:3000";
function submit(value: unknown, site = origin) {
  return new Request(origin + "/api/suggestions", {
    method: "POST",
    headers: { origin: site, "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
}
afterEach(() => vi.unstubAllEnvs());
describe("public suggestions", () => {
  it("retains only a public domain, and accepts a short correction", () => {
    expect(
      suggestionSchema.parse({
        ...proposal,
        website: "https://WWW.example.cm/",
      }).website,
    ).toBe("example.cm");
    expect(
      suggestionSchema.parse({
        ...proposal,
        kind: "correction",
        reason: "Le délai de résiliation a changé.",
      }).kind,
    ).toBe("correction");
  });
  it.each([
    "http://127.0.0.1",
    "http://169.254.169.254",
    "0x7f000001",
    "10.0.0.1",
    "192.168.1.10",
    "[::1]",
    "example.local",
    "123456789.cm",
    "localhost",
    "public.example/@user",
    "example.cm/details",
    "example.cm?key=test",
    "example.cm#fragment",
    "https://secret@public.example",
    "file:///tmp/test",
    "example.cm:81",
  ])("refuses private, credentialed or deep links (%s)", (website) => {
    expect(suggestionSchema.safeParse({ ...proposal, website }).success).toBe(
      false,
    );
  });
  it.each([
    { name: "   " },
    { reason: "0000 0000 1234" },
    { name: "I was debited" },
    { reason: "J’ai été débité" },
    { reason: "MON code secret" },
    { reason: "x@example.com" },
    { reason: "PIN 123" },
    { reason: "Appelez au 6 99 99 99 99" },
    { reason: "<script>" },
    { fax: "spam" },
    { kind: "correction" },
    { category: "untrusted" },
    { country: "ZZ" },
    { state: "approved" },
    { extra: "secret" },
    { reason: "texte ".repeat(35) },
  ])("rejects invalid content %#", (field) => {
    expect(suggestionSchema.safeParse({ ...proposal, ...field }).success).toBe(
      false,
    );
  });
  it("accepts an anonymous submission without disclosing its contents, a queue ID or raw IP", async () => {
    vi.stubEnv("APP_BASE_URL", origin);
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "false");
    vi.stubEnv("DATABASE_URL", "postgres://localhost/silentdiff_test");
    vi.stubEnv("CONTEXT_DEV_API_KEY", "unused_for_local_submissions");
    persist.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const req = submit(proposal);
    req.headers.set("x-forwarded-for", "127.0.0.1");
    const response = await POST(req);
    expect(response.status).toBe(202);
    expect(await response.text()).toBe("");
    expect(persist).toHaveBeenCalledWith(
      expect.objectContaining(proposal),
      expect.stringMatching(/^[a-f0-9]{64}$/u),
    );
    expect((await POST(submit(proposal))).status).toBe(429);
    expect((await POST(submit({ ...proposal, reason: "My PIN" }))).status).toBe(
      400,
    );
    expect(persist).toHaveBeenCalledTimes(2);
  });
  it("blocks cross-origin writes, malformed or oversized bodies and unauthenticated review", async () => {
    vi.stubEnv("APP_BASE_URL", origin);
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
    expect(
      (await POST(submit(proposal, "https://foreign.example"))).status,
    ).toBe(403);
    expect(
      (await POST(submit({ ...proposal, reason: "X".repeat(4097) }))).status,
    ).toBe(400);
    expect((await POST(submit(null))).status).toBe(400);
    expect((await POST(submit(proposal))).status).toBe(503);
    expect(
      (await GET(new Request(origin + "/api/admin/suggestions"))).status,
    ).toBe(403);
    expect((await PATCH(submit(proposal))).status).toBe(403);
  });
});
const database = testDatabaseUrl();
it.skipIf(!database)(
  "atomically limits, deduplicates, reviews and expires proposals without starting a watch",
  async () => {
    if (!database) throw Error("Local test database required");
    const schema = "suggestions_" + randomUUID().replaceAll("-", "");
    const admin = createDbPool(database);
    const url = new URL(database);
    url.searchParams.set("options", "-csearch_path=" + schema);
    const pool = createDbPool(url.href);
    try {
      await admin.query("CREATE SCHEMA " + schema);
      await runMigrations(url.href);
      const db = new SuggestionStore(pool);
      const requests = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          db.submit(
            suggestionSchema.parse({
              ...proposal,
              name: i % 2 ? "energie de quartier" : proposal.name,
            }),
            "same",
          ),
        ),
      );
      expect(requests.filter(Boolean)).toHaveLength(5);
      const results = inboxSchema.parse(await db.inbox([], 0));
      expect(results.rows).toHaveLength(1);
      const item = results.rows[0];
      if (!item) throw Error("Missing submission");
      const { id } = item;
      expect(item.state).toBe("submitted");
      expect(await db.review({ id, state: "approved" }, [])).toBe(false);
      expect(await db.review({ id, state: "review" }, [])).toBe(true);
      expect(await db.review({ id, state: "approved" }, [])).toBe(true);
      const source = cameroon[0];
      expect(
        await db.review({ id, state: "active", source: source.id }, []),
      ).toBe(false);
      for (const table of [
        "regional_library",
        "user_subscriptions",
        "library_watches",
        "jobs",
      ])
        expect((await pool.query("SELECT 1 FROM " + table)).rowCount).toBe(0);
      await pool.query("INSERT INTO regional_library(url) VALUES ($1)", [
        source.url,
      ]);
      expect(
        await db.review({ id, state: "active", source: source.id }, [
          source.id,
        ]),
      ).toBe(true);
      expect((await db.inbox([source.id], 0)).rows[0]?.state).toBe("active");
      expect((await db.inbox([], 0)).rows[0]?.state).toBe("approved");
      expect(await db.review({ id, state: "review" }, [])).toBe(true);
      expect(await db.review({ id, state: "rejected" }, [])).toBe(true);
      expect((await db.inbox([source.id], 0)).rows[0]?.state).toBe("rejected");
      await pool.query(
        "UPDATE source_suggestions SET created_at=now()-interval '91 days'",
      );
      expect((await db.inbox([], 0)).rows).toEqual([]);
      await db.submit(suggestionSchema.parse(proposal), "other");
      expect((await db.inbox([], 0)).rows[0]?.id).not.toBe(id);
    } finally {
      await pool.end();
      await admin.end();
    }
  },
);
