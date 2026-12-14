import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "@/application/passwords";
import { POST as login } from "@/app/api/auth/admin-login/route";
import { GET as profile } from "@/app/api/admin/profile/route";
import { signSessionToken } from "@/application/auth";

const mocks = vi.hoisted(() => ({
  cookieValue: "",
  findAdminByEmail: vi.fn(),
  getAdminOverview: vi.fn(),
  getInstanceSettings: vi.fn(),
  updateInstanceSettings: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (mocks.cookieValue ? { value: mocks.cookieValue } : undefined),
  }),
}));

vi.mock("@/db/runtime", () => ({
  getRuntimePostgresRepository: () => ({
    findAdminByEmail: mocks.findAdminByEmail,
    getAdminOverview: mocks.getAdminOverview,
    unconfirmedCreationCount: async () => 0,
    listMonitorTargets: async () => [],
    getInstanceSettings: mocks.getInstanceSettings,
    updateInstanceSettings: mocks.updateInstanceSettings,
  }),
}));

import {
  GET as getAdminSettings,
  PATCH as patchAdminSettings,
} from "@/app/api/admin/settings/route";

describe("production operator access and settings", () => {
  const originalEnv = { ...process.env };
  const sessionSecret = "settings-test-session-secret-with-more-than-32-chars";

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_BASE_URL: "http://localhost:3000",
      SESSION_SECRET: sessionSecret,
      SILENTDIFF_DEMO_MODE: "false",
      CONTEXT_DEV_API_KEY: "ctx_test_key",
      DATABASE_URL: "postgres://test:test@localhost:5432/silentdiff",
    };
    mocks.cookieValue = signSessionToken(
      {
        userId: "admin-test",
        email: "admin@example.com",
        role: "instance_admin",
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
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it("writes the public-signup switch to PostgreSQL and returns its persisted value", async () => {
    const response = await patchAdminSettings(
      new Request("http://localhost:3000/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowPublicSignups: false }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.updateInstanceSettings).toHaveBeenCalledWith({
      allowPublicSignups: false,
    });
    await expect(response.json()).resolves.toMatchObject({
      settings: { allowPublicSignups: false },
    });
  });

  it("reads the persisted public-signup switch for the admin panel", async () => {
    const response = await getAdminSettings();

    expect(response.status).toBe(200);
    expect(mocks.getInstanceSettings).toHaveBeenCalledOnce();
    await expect(response.json()).resolves.toMatchObject({
      settings: { allowPublicSignups: false },
    });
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
    await expect((await profile()).json()).resolves.toEqual({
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
    expect((await getAdminSettings()).status).toBe(403);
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
      new Request("https://app.example/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    );
    expect(mocks.updateInstanceSettings).toHaveBeenCalledWith(patch);
    await expect(response.json()).resolves.toMatchObject({
      settings: patch,
      sharedSources: [],
      analytics: { totalUsers: 3 },
    });
  });
});
