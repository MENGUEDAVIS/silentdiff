import {
  PATCH as regional,
  PUT as publish,
  POST as regulations,
} from "@/app/api/admin/regional/route";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as reviewSuggestion } from "@/app/api/admin/suggestions/route";
import { hashPassword } from "@/application/passwords";
import { POST as login } from "@/app/api/auth/admin-login/route";
import {
  GET as profile,
  PATCH as patchProfile,
} from "@/app/api/admin/profile/route";
import { signSessionToken, SESSION_COOKIE_NAME } from "@/application/auth";
import { POPULAR_SOURCES } from "@/data/popular-sources";

const mocks = vi.hoisted(() => ({
  cookieValue: "",
  recordAiUsage: vi.fn(),
  findAdminByEmail: vi.fn(),
  getAdminOverview: vi.fn(),
  getInstanceSettings: vi.fn(),
  updateInstanceSettings: vi.fn(),
}));

function operatorRequest(
  url = "http://localhost:3000/api/admin/settings",
  options: RequestInit = {},
) {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) {
    if (!headers.has("origin")) headers.set("origin", "http://localhost:3000");
    if (!headers.has("content-type"))
      headers.set("content-type", "application/json");
  }
  if (mocks.cookieValue)
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${mocks.cookieValue}`);
  return new Request(url, { ...options, headers });
}

vi.mock("@/db/runtime", () => ({
  getRuntimePostgresRepository: () => ({
    adminSessions: { issue: async () => true, active: async () => true },
    findAdminByEmail: mocks.findAdminByEmail,
    recordAiUsage: mocks.recordAiUsage,
    getAdminOverview: mocks.getAdminOverview,
    library: { list: async () => [], regional: async () => [] },
    unconfirmedCreationCount: async () => 0,
    listMonitorTargets: async () => [],
    getInstanceSettings: mocks.getInstanceSettings,
    updateInstanceSettings: mocks.updateInstanceSettings,
  }),
}));

import {
  GET as getAdminSettings,
  PATCH as patchAdminSettings,
  POST as postAdminSettings,
} from "@/app/api/admin/settings/route";

describe("production operator access and settings", () => {
  const sessionSecret = "settings-test-session-secret-with-more-than-32-chars";

  beforeEach(() => {
    const env = {
      NODE_ENV: "test",
      APP_BASE_URL: "http://localhost:3000",
      SESSION_SECRET: sessionSecret,
      SILENTDIFF_DEMO_MODE: "false",
      CONTEXT_DEV_API_KEY: "ctx_test_key",
      DATABASE_URL: "postgres://test:test@localhost:5432/silentdiff",
    };
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    mocks.cookieValue = signSessionToken(
      {
        userId: "admin-test",
        email: "admin@example.com",
        role: "instance_admin",
        sid: "synthetic-operator-session",
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      sessionSecret,
    );
    mocks.findAdminByEmail.mockResolvedValue({
      id: "admin-test",
      email: "admin@example.com",
      passwordHash: hashPassword("test passphrase"),
      displayName: "Operator",
      createdAt: "2026-12-08T12:00:00Z",
    });
    mocks.getAdminOverview.mockResolvedValue({
      sharedSources: [],
      analytics: { totalUsers: 3 },
    });
    mocks.getInstanceSettings.mockResolvedValue({
      id: 1,
      monthlyCreditCap: 10_000,
      maxActiveMonitors: 85,
      defaultWindowDays: 30,
      allowPublicSignups: false,
      killSwitchActive: false,
      updatedAt: "2026-12-08T12:00:00.000Z",
    });
    mocks.updateInstanceSettings.mockResolvedValue({
      id: 1,
      monthlyCreditCap: 10_000,
      maxActiveMonitors: 85,
      defaultWindowDays: 30,
      allowPublicSignups: false,
      killSwitchActive: false,
      updatedAt: "2026-12-08T12:00:00.000Z",
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("requires a console origin and JSON before reading any operator mutation", async () => {
    for (const [handler, method] of [
      [patchProfile, "PATCH"],
      [patchAdminSettings, "PATCH"],
      [postAdminSettings, "POST"],
      [regional, "PATCH"],
      [regulations, "POST"],
      [publish, "PUT"],
      [reviewSuggestion, "PATCH"],
    ] as const) {
      const invalidHeaders: HeadersInit[] = [
        { origin: "https://other.example" },
        { origin: "null" },
        { "content-type": "text/plain" },
      ];
      for (const headers of invalidHeaders) {
        const request = operatorRequest(undefined, {
          method,
          headers,
          body: "{}",
        });
        expect((await handler(request)).status).toBe(403);
        expect(request.bodyUsed).toBe(false);
      }
      const missing = operatorRequest(undefined, { method, body: "{}" });
      missing.headers.delete("origin");
      expect((await handler(missing)).status).toBe(403);
    }
    expect(mocks.updateInstanceSettings).not.toHaveBeenCalled();
  });

  it("accepts only declared settings within the JSON budget", async () => {
    for (const body of [
      JSON.stringify({ allowPublicSignups: true, extra: true }),
      " ".repeat(16384) + "{}",
      "{",
    ]) {
      const response = await patchAdminSettings(
        operatorRequest(undefined, { method: "PATCH", body }),
      );
      expect(response.status).toBe(400);
    }
    expect(mocks.updateInstanceSettings).not.toHaveBeenCalled();
  });

  function probeBedrock() {
    return postAdminSettings(
      operatorRequest("https://app.example/api/admin/settings", {
        method: "POST",
        body: JSON.stringify({ action: "probe_bedrock", locale: "fr" }),
      }),
    );
  }

  it.each([
    [403, "bedrock:InvokeModel"],
    [400, "modèle"],
    [429, "quota"],
    [503, "HTTP 503"],
    [200, "citations"],
  ] as const)(
    "diagnoses Bedrock HTTP %i without leaking the provider response",
    async (status, reason) => {
      vi.stubEnv("AI_PROVIDER", "bedrock");
      vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "test-key");
      vi.stubEnv("ENABLE_AI_EXPLAINER", "true");
      const network = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response("private AWS response", { status }));
      vi.stubGlobal("fetch", network);
      const response = await probeBedrock();
      expect(mocks.recordAiUsage).toHaveBeenCalledExactlyOnceWith({
        scope: "admin",
        provider: "bedrock",
        model: expect.any(String),
        inputTokens: null,
        outputTokens: null,
      });
      const result: unknown = await response.json();
      expect(result).toMatchObject({
        ok: false,
        message: expect.stringContaining(reason),
      });
      expect(JSON.stringify(result)).not.toMatch(
        /private AWS response|test-key/,
      );
      expect(network).toHaveBeenCalledOnce();
    },
  );

  it("recognizes the AWS account restriction separately from bad model requests", async () => {
    vi.stubEnv("AI_PROVIDER", "bedrock");
    vi.stubEnv("ENABLE_AI_EXPLAINER", "true");
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "test-key");
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json(
            { message: "Operation not allowed", detail: "private metadata" },
            { status: 400 },
          ),
        ),
    );
    const result: unknown = await (await probeBedrock()).json();
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringContaining("AWS Support"),
    });
    expect(JSON.stringify(result)).not.toContain("private metadata");
  });

  it("does not contact Bedrock for a stale operator, an emergency stop, disabled summaries or a missing key", async () => {
    vi.stubEnv("AI_PROVIDER", "bedrock");
    vi.stubEnv("ENABLE_AI_EXPLAINER", "true");
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "test-key");
    const network = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", network);
    mocks.findAdminByEmail.mockResolvedValueOnce(null);
    expect((await probeBedrock()).status).toBe(403);
    mocks.getInstanceSettings.mockResolvedValueOnce({ killSwitchActive: true });
    expect((await probeBedrock()).status).toBe(423);
    vi.stubEnv("ENABLE_AI_EXPLAINER", "false");
    expect(await (await probeBedrock()).json()).toMatchObject({ ok: false });
    vi.stubEnv("ENABLE_AI_EXPLAINER", "true");
    vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "");
    expect(await (await probeBedrock()).json()).toMatchObject({ ok: false });
    expect(network).not.toHaveBeenCalled();
  });

  it("writes the public-signup switch to PostgreSQL and returns its persisted value", async () => {
    const response = await patchAdminSettings(
      operatorRequest("http://localhost:3000/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allowPublicSignups: false,
          currentPassword: "test passphrase",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.updateInstanceSettings).toHaveBeenCalledWith(
      {
        allowPublicSignups: false,
      },
      expect.objectContaining({ id: "admin-test" }),
    );
    await expect(response.json()).resolves.toMatchObject({
      settings: { allowPublicSignups: false },
    });
  });

  it("rejects a cross-origin library refresh even with the admin cookie", async () => {
    const response = await postAdminSettings(
      operatorRequest(undefined, {
        method: "POST",
        headers: { origin: "https://example.org" },
        body: JSON.stringify({
          action: "library",
          operation: "refresh",
          id: "a".repeat(64),
        }),
      }),
    );
    expect(response.status).toBe(403);
  });
  it("bounds regional operations to the console and curated choices", async () => {
    for (const handler of [regional, regulations]) {
      const invoke = (origin: string) =>
        handler(
          operatorRequest(undefined, {
            method: "POST",
            headers: { origin },
            body: JSON.stringify({ id: "unknown", enabled: true }),
          }),
        );
      expect((await invoke("https://example.org")).status).toBe(403);
      expect((await invoke("http://localhost:3000")).status).toBe(400);
    }
  });
  it("reads the persisted public-signup switch for the admin panel", async () => {
    const response = await getAdminSettings(operatorRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getInstanceSettings).toHaveBeenCalledOnce();
    await expect(response.json()).resolves.toMatchObject({
      settings: { allowPublicSignups: false },
      library: [],
    });
  });

  it("protects the operator session on HTTPS outside production", async () => {
    vi.stubEnv("APP_BASE_URL", "https://app.example");
    const body = new FormData();
    body.set("email", "admin@example.com");
    body.set("password", "test passphrase");
    const response = await login(
      new Request("https://app.example/api/auth/admin-login", {
        method: "POST",
        body,
      }),
    );
    const cookie = response.cookies.get(SESSION_COOKIE_NAME);
    expect(cookie?.secure).toBe(true);
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("lax");
    expect(cookie?.path).toBe("/");
    expect(cookie?.domain).toBeUndefined();
    expect(cookie?.maxAge).toBe(43200);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("accepts the persisted password and never returns the hash", async () => {
    const body = new FormData();
    body.set("email", "admin@example.com");
    body.set("password", "test passphrase");
    const response = await login(
      new Request("https://app.example/api/auth/admin-login", {
        method: "POST",
        body,
      }),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/en/admin",
    );
    expect(response.headers.get("set-cookie")).toBeTruthy();
    await expect(
      (
        await profile(
          operatorRequest("http://localhost:3000/api/admin/profile"),
        )
      ).json(),
    ).resolves.toEqual({
      profile: {
        id: "admin-test",
        email: "admin@example.com",
        displayName: "Operator",
        createdAt: "2026-12-08T12:00:00Z",
      },
    });
  });

  it("rejects stale administrator sessions", async () => {
    mocks.findAdminByEmail.mockResolvedValueOnce(null);
    expect((await getAdminSettings(operatorRequest())).status).toBe(403);
  });

  it("rejects unapproved URLs and non-admin imports before any provider call", async () => {
    const send = (urls: string[]) =>
      postAdminSettings(
        operatorRequest("https://app.example/api/admin/settings", {
          method: "POST",
          body: JSON.stringify({ action: "import_popular_sources", urls }),
        }),
      );
    const first = POPULAR_SOURCES[0];
    if (!first) throw new Error("Missing public page.");
    const network = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", network);
    expect(
      (await send([first.sourceUrl, "https://example.com/other"])).status,
    ).toBe(400);
    expect((await send([first.sourceUrl, first.sourceUrl])).status).toBe(400);
    mocks.cookieValue = "";
    expect((await send([first.sourceUrl])).status).toBe(403);
    expect(network).not.toHaveBeenCalled();
  });

  it("sends the whole patch to the database and reads the live overview", async () => {
    const patch = {
      killSwitchActive: true,
      monthlyCreditCap: 0,
      maxActiveMonitors: 1,
      defaultWindowDays: 7,
    };
    mocks.updateInstanceSettings.mockResolvedValueOnce(patch);
    const response = await patchAdminSettings(
      operatorRequest("https://app.example/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({ ...patch, currentPassword: "test passphrase" }),
      }),
    );
    expect(mocks.updateInstanceSettings).toHaveBeenCalledWith(
      patch,
      expect.objectContaining({ id: "admin-test" }),
    );
    await expect(response.json()).resolves.toMatchObject({
      settings: patch,
      sharedSources: [],
      analytics: { totalUsers: 3 },
    });
  });
});
