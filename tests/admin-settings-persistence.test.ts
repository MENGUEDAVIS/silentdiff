import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signSessionToken } from "@/application/auth";

const mocks = vi.hoisted(() => ({
  cookieValue: "",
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
    getInstanceSettings: mocks.getInstanceSettings,
    updateInstanceSettings: mocks.updateInstanceSettings,
  }),
}));

import {
  GET as getAdminSettings,
  PATCH as patchAdminSettings,
} from "@/app/api/admin/settings/route";

describe("production admin signup setting persistence", () => {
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
});
