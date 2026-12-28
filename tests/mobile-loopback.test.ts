import { existsSync } from "node:fs";
import { GET as profile } from "@/app/api/app/profile/route";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { GET, POST } from "@/app/api/app/activity/route";
import { PATCH } from "@/app/api/app/subscriptions/route";
import { POST as login } from "@/app/api/auth/request-link/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { recordObservedDocument } from "@/application/change-pipeline";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import { hashPassword } from "@/application/passwords";
import { testDatabaseUrl } from "@/config/test-database";
import { runMigrations } from "@/db/migrate";
import { createDbPool } from "@/db/pool";
import { PostgresRepository } from "@/db/repository";
import { loadVerifiedFixture } from "@/fixtures/registry";
const database = testDatabaseUrl();
// Explicit opt-in only. The temporary marker is created by the device test runner.
const bridge = existsSync("node_modules/.mobile-pixel-bridge");
const v1 = loadVerifiedFixture("northstar-pricing-v1"),
  v2 = loadVerifiedFixture("northstar-pricing-v2");
// Use the fictional catalogue with production sessions, SQL, handlers and comparisons.
vi.mock("@/application/footprint", () => ({
  footprintCatalogue: () => [
    { id: v1.companySlug, documents: [{ url: v1.sourceUrl }] },
  ],
}));

const activity = "/api/app/activity",
  subscriptions = "/api/app/subscriptions",
  requestLink = "/api/auth/request-link",
  signOut = "/api/auth/logout";
const handlers = new Map<string, (req: Request) => Promise<Response>>([
  ["GET " + activity, GET],
  ["GET /api/app/profile", profile],
  ["POST " + activity, POST],
  ["PATCH " + subscriptions, PATCH],
  ["POST " + requestLink, login],
  ["POST " + signOut, logout],
]);
const feed = z.object({
  schema: z.literal(1),
  subscriptions: z.array(
    z.object({ id: z.uuid(), sourceUrl: z.string(), status: z.string() }),
  ),
  changes: z.array(
    z.object({ id: z.uuid(), sourceUrl: z.string(), summary: z.string() }),
  ),
});

// Run against a disposable silentdiff_test instance. Each run uses an isolated schema.
it.skipIf(!database)(
  bridge
    ? "Pixel bridge: local HTTP and PostgreSQL"
    : "HTTP + PostgreSQL: login, single delivery, isolation, pause, revocation",
  async () => {
    if (!database || globalThis.__silentdiffPostgresRepositoryV1)
      throw new Error("Requires an isolated test database");
    const schema = "mobile_" + randomUUID().replaceAll("-", "");
    const admin = createDbPool(database);
    try {
      await admin.query("CREATE SCHEMA " + schema);
    } finally {
      await admin.end();
    }
    const url = new URL(database);
    url.searchParams.set("options", "-csearch_path=" + schema);
    const pool = createDbPool(url.href);
    let origin = "";
    let ready = !bridge;
    let finish: () => void = () => {};
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const server = createServer(async (req, res) => {
      try {
        if (!ready) {
          res.writeHead(503).end();
          return;
        }
        const target = new URL(req.url ?? "/", origin);
        const route = handlers.get(req.method + " " + target.pathname);
        if (
          !route ||
          target.origin !== origin ||
          req.socket.remoteAddress !== "127.0.0.1" ||
          (bridge &&
            (req.headers.host !== "127.0.0.1:43827" ||
              (req.headers.origin && req.headers.origin !== origin)))
        ) {
          res.writeHead(404).end();
          return;
        }
        const body: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 8192) {
            res.writeHead(413).end();
            return;
          }
          body.push(chunk);
        }
        if (bridge && target.pathname === requestLink) {
          const form = new URLSearchParams(Buffer.concat(body).toString());
          if (
            form.get("mode") !== "login" ||
            form.get("email") !== "pixel@example.invalid" ||
            !req.headers["content-type"]?.startsWith(
              "application/x-www-form-urlencoded",
            )
          ) {
            res.writeHead(403).end();
            return;
          }
        }
        const headers = new Headers();
        for (const key of ["content-type", "origin", "cookie"]) {
          const value = req.headers[key];
          if (typeof value === "string") headers.set(key, value);
        }
        const response = await route(
          new Request(target, {
            method: req.method,
            headers,
            body: body.length ? Buffer.concat(body) : undefined,
          }),
        );
        res.writeHead(response.status, Object.fromEntries(response.headers));
        if (bridge && target.pathname === "/fixture/finish" && response.ok)
          res.once("finish", finish);
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch {
        res.writeHead(500).end();
      }
    });
    try {
      expect((await runMigrations(url.href)).length).toBeGreaterThan(0);
      expect(await runMigrations(url.href)).toEqual([]);
      server.listen(bridge ? 43827 : 0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("Missing loopback port");
      origin = "http://127.0.0.1:" + address.port;
      const secret = randomUUID();
      vi.stubEnv("APP_BASE_URL", origin);
      vi.stubEnv("SILENTDIFF_DEMO_MODE", "false");
      vi.stubEnv("SESSION_SECRET", secret);
      vi.stubEnv("DATABASE_URL", url.href);
      vi.stubEnv("CONTEXT_DEV_API_KEY", "synthetic-disabled");
      vi.stubEnv("ENABLE_GLOBAL_KILL_SWITCH", "false");
      const local = globalThis.fetch;
      const outbound = vi.fn(() => {
        throw new Error("External requests are disabled");
      });
      vi.stubGlobal("fetch", outbound);
      const repo = new PostgresRepository(pool);
      globalThis.__silentdiffPostgresRepositoryV1 = repo;
      const password = bridge ? "SilentDiff-Fiction-2026!" : randomUUID(),
        passwordHash = hashPassword(password);
      const user = (name: string, verified = true) =>
        repo.createUser({
          email: name + "@example.invalid",
          passwordHash,
          emailVerified: verified,
          emailAlertsEnabled: false,
        });
      const seed = await repo.createUser({
        email: "seed@example.invalid",
        emailVerified: true,
        emailAlertsEnabled: false,
      });
      const source = {
        sourceId: randomUUID(),
        sourceUrl: v1.sourceUrl,
        companyName: v1.companyName,
        documentTitle: "Pricing",
      };
      // A separate subscriber keeps the source active after the tested user pauses.
      await pool.query(
        "INSERT INTO shared_sources(id,company_name,domain,document_title,category,canonical_url,uses_context_changes) VALUES ($1,$2,'northstar-cloud.example',$3,'pricing',$4,true)",
        [
          source.sourceId,
          source.companyName,
          source.documentTitle,
          source.sourceUrl,
        ],
      );
      await pool.query(
        "INSERT INTO user_subscriptions(user_id,shared_source_id,expires_at) VALUES ($1,$2,NOW()+INTERVAL '7 days')",
        [seed.id, source.sourceId],
      );
      const baselineStore = new PostgresMonitorState(repo, secret);
      const capture = (text: string) =>
        recordObservedDocument({
          source,
          baselineStore,
          httpStatus: 200,
          rawHtml: "",
          extractedText: text,
          provenance: "live_raw_html",
        });
      expect((await capture(v1.content)).status).toBe("initialized_baseline");
      if (bridge) {
        const pixel = await user("pixel");
        let stage = 1;
        const advance = async (expected: number, text: string) => {
          if (stage !== expected) return new Response(null, { status: 409 });
          stage = 0;
          const result = await capture(text);
          if (result.status !== "change_detected")
            return new Response(null, { status: 500 });
          stage = expected + 1;
          return Response.json({ ok: true, status: result.status });
        };
        handlers.set("GET /fixture", async () =>
          Response.json({ serviceId: v1.companySlug, sourceUrl: v1.sourceUrl }),
        );
        handlers.set("POST /fixture/second", () => advance(1, v2.content));
        handlers.set("POST /fixture/third", () => advance(2, v1.content));
        handlers.set("POST /fixture/finish", async () =>
          Response.json({ ok: true }),
        );
        ready = true;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            finished,
            new Promise<void>((_, reject) => {
              timeout = setTimeout(
                () => reject(new Error("Local client timed out")),
                174000,
              );
            }),
          ]);
        } finally {
          clearTimeout(timeout);
        }
        expect(stage).toBe(3);
        expect(await repo.listUserSubscriptions(pixel.id)).toMatchObject([
          { status: "paused", canonicalUrl: v1.sourceUrl },
        ]);
        expect(await repo.changes.listForUser(pixel.id)).toHaveLength(1);
        expect(await repo.changes.listForUser(seed.id)).toHaveLength(2);
        expect((await pool.query("SELECT 1 FROM budget_ledger")).rowCount).toBe(
          0,
        );
        expect(outbound).not.toHaveBeenCalled();
        return;
      }
      const [a, b, pending] = await Promise.all([
        user("a"),
        user("b"),
        user("pending", false),
      ]);
      const http = (path: string, cookie = "", method = "GET", body?: object) =>
        local(origin + path, {
          method,
          redirect: "manual",
          headers: {
            origin,
            cookie,
            "content-type":
              body instanceof URLSearchParams
                ? "application/x-www-form-urlencoded"
                : "application/json",
          },
          body: body instanceof URLSearchParams ? body : JSON.stringify(body),
        });
      async function session(email: string) {
        const r = await http(
          requestLink,
          "",
          "POST",
          new URLSearchParams({ mode: "login", locale: "fr", email, password }),
        );
        expect(r.status).toBe(303);
        const cookie = r.headers.get("set-cookie")?.split(";")[0];
        if (!cookie) throw new Error("Login failed");
        return cookie;
      }
      const first = await session(a.email),
        second = await session(b.email),
        unverified = await session(pending.email);
      const follow = (cookie: string) =>
        http(activity, cookie, "POST", {
          serviceId: v1.companySlug,
          sourceUrl: v1.sourceUrl,
          confirmed: true,
        });
      async function list(cookie: string) {
        const r = await http(activity + "?lang=fr", cookie);
        expect(r.status).toBe(200);
        expect(r.headers.get("cache-control")).toBe("private, no-store");
        return feed.parse(await r.json());
      }
      expect((await http(activity)).status).toBe(401);
      expect((await follow(unverified)).status).toBe(403);
      await pool.query(
        "UPDATE instance_settings SET kill_switch_active=true WHERE id=1",
      );
      expect((await follow(first)).status).toBe(409);
      await pool.query(
        "UPDATE instance_settings SET kill_switch_active=false WHERE id=1",
      );
      expect(
        (await Promise.all([follow(first), follow(first)])).map(
          (r) => r.status,
        ),
      ).toEqual([200, 200]);
      const initial = await list(first);
      expect(initial.changes).toHaveLength(0);
      expect(initial.subscriptions).toHaveLength(1);
      const watch = initial.subscriptions[0];
      if (!watch) throw new Error("Missing subscription");
      expect(watch).toMatchObject({
        status: "active",
        sourceUrl: v1.sourceUrl,
      });
      expect((await capture(v2.content)).status).toBe("change_detected");
      expect((await capture(v2.content)).status).toBe("no_change");
      const changes = (await list(first)).changes;
      expect(changes).toHaveLength(1);
      const event = changes[0];
      if (!event) throw new Error("Missing activity");
      expect(event.sourceUrl).toBe(v1.sourceUrl);
      expect(event.summary.length).toBeGreaterThan(0);
      const detail = activity + "?id=" + event.id;
      expect((await list(second)).changes).toEqual([]);
      expect((await http(detail, second)).status).toBe(404);
      const r = await http(detail, first);
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({
        id: event.id,
        sourceUrl: v1.sourceUrl,
        before: v1.content.split("\n").slice(2),
        after: v2.content.split("\n").slice(2),
      });
      const pause = (cookie: string) =>
        http(subscriptions, cookie, "PATCH", { id: watch.id, action: "pause" });
      expect((await pause(second)).status).toBe(404);
      expect((await pause(first)).status).toBe(200);
      expect((await list(first)).subscriptions[0]?.status).toBe("paused");
      expect((await capture(v1.content)).status).toBe("change_detected");
      expect((await list(first)).changes).toEqual(changes);
      expect(await repo.changes.listForUser(seed.id)).toHaveLength(2);
      expect(
        (
          await pool.query(
            "SELECT state FROM change_recipients WHERE subscription_id=$1",
            [watch.id],
          )
        ).rows,
      ).toEqual([{ state: "skipped" }]);
      expect((await pool.query("SELECT 1 FROM budget_ledger")).rowCount).toBe(
        0,
      );
      expect(
        (
          await http(
            signOut,
            first,
            "POST",
            new URLSearchParams({ locale: "fr" }),
          )
        ).status,
      ).toBe(303);
      expect((await http(activity, first)).status).toBe(401);
      expect(outbound).not.toHaveBeenCalled();
    } finally {
      if (server.listening) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
      delete globalThis.__silentdiffPostgresRepositoryV1;
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      await pool.end();
    }
  },
  bridge ? 180000 : 30000,
);
