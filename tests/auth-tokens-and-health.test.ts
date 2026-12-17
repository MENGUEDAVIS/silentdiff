import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/application/auth";
import { loadConfig } from "@/config";
import { getSharedLocalEmailProvider } from "@/adapters/email";
import { POST as forgotPasswordPost } from "@/app/api/auth/forgot-password/route";
import { POST as resetPasswordPost } from "@/app/api/auth/reset-password/route";
import { GET as verifyEmailGet } from "@/app/api/auth/verify-email/route";
import { GET as healthGet } from "@/app/api/health/route";
import {
  GET as unsubscribeGet,
  POST as unsubscribePost,
} from "@/app/api/unsubscribe/route";
import {
  authenticateAdmin,
  authenticateOrRegisterUser,
  getUserProfile,
  updateUserProfile,
} from "@/application/runtime-state";
import {
  consumeToken,
  generateSingleUseToken,
  issueToken,
  resetTokenStore,
} from "@/application/tokens";

describe("Single-use auth & unsubscribe tokens", () => {
  beforeEach(() => {
    resetTokenStore();
    getSharedLocalEmailProvider().sent.length = 0;
  });

  it("generates a 32-byte base64url rawToken and matching SHA-256 hex tokenHash", () => {
    const first = generateSingleUseToken();
    const second = generateSingleUseToken();

    // 32 random bytes encoded as base64url is always 43 characters
    expect(first.rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(first.tokenHash).toBe(
      createHash("sha256").update(first.rawToken, "utf8").digest("hex"),
    );
    expect(first.rawToken).not.toBe(second.rawToken);
    expect(first.tokenHash).not.toBe(second.tokenHash);
  });

  it("enforces single-use consumption and rejects replays", () => {
    const now = Date.UTC(2026, 11, 6, 12, 0, 0);
    const issued = issueToken({
      purpose: "verify_email",
      userId: "usr_local_1",
      email: "user@silentdiff.local",
      ttlMs: 60_000,
      nowMs: now,
    });

    const firstConsume = consumeToken({
      rawToken: issued.rawToken,
      expectedPurpose: "verify_email",
      nowMs: now + 10_000,
    });
    expect(firstConsume).toEqual({
      userId: "usr_local_1",
      email: "user@silentdiff.local",
      purpose: "verify_email",
    });

    // Replay attempt must return null
    const replayConsume = consumeToken({
      rawToken: issued.rawToken,
      expectedPurpose: "verify_email",
      nowMs: now + 15_000,
    });
    expect(replayConsume).toBeNull();
  });

  it("rejects tokens at or after their strict UTC expiration timestamp", () => {
    const now = Date.UTC(2026, 11, 6, 12, 0, 0);
    const issued = issueToken({
      purpose: "reset_password",
      userId: "usr_local_1",
      email: "user@silentdiff.local",
      ttlMs: 3_600_000,
      nowMs: now,
    });

    // At exact expiry boundary -> rejected
    expect(
      consumeToken({
        rawToken: issued.rawToken,
        expectedPurpose: "reset_password",
        nowMs: now + 3_600_000,
      }),
    ).toBeNull();

    // Past expiry -> still rejected
    expect(
      consumeToken({
        rawToken: issued.rawToken,
        expectedPurpose: "reset_password",
        nowMs: now + 3_600_001,
      }),
    ).toBeNull();
  });

  it("rejects purpose mismatch without consuming the token for a different purpose", () => {
    const now = Date.UTC(2026, 11, 6, 12, 0, 0);
    const issued = issueToken({
      purpose: "unsubscribe",
      userId: "usr_local_1",
      email: "user@silentdiff.local",
      ttlMs: 60_000,
      nowMs: now,
    });

    expect(
      consumeToken({
        rawToken: issued.rawToken,
        expectedPurpose: "reset_password",
        nowMs: now + 1_000,
      }),
    ).toBeNull();

    // Original purpose still works once
    expect(
      consumeToken({
        rawToken: issued.rawToken,
        expectedPurpose: "unsubscribe",
        nowMs: now + 2_000,
      }),
    ).not.toBeNull();
  });
});

it("keeps the French recovery form in French for invalid input", async () => {
  const form = new FormData();
  form.set("locale", "fr");
  form.set("email", "marie@local");
  const response = await forgotPasswordPost(
    new Request("https://example.org/api/auth/forgot-password", {
      method: "POST",
      body: form,
    }),
  );
  expect(new URL(response.headers.get("location") ?? "").pathname).toBe(
    "/fr/forgot-password",
  );
});

describe("GET /api/health", () => {
  it("returns HTTP 200 with ok status and never leaks secrets or env values", async () => {
    vi.stubEnv("SESSION_SECRET", "super-secret-canary-value-123456");
    try {
      const res = await healthGet();
      expect(res.status).toBe(200);
      const rawText = await res.text();
      expect(rawText).not.toContain("super-secret-canary-value-123456");
      expect(rawText).not.toContain("DATABASE_URL");
      expect(rawText).not.toContain("ADMIN_ACCESS_KEY");

      const body = JSON.parse(rawText) as {
        status: string;
        timestamp: string;
        service: string;
      };
      expect(body.status).toBe("ok");
      expect(body.service).toBe("silentdiff");
      expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
      expect(Object.keys(body).sort()).toEqual([
        "service",
        "status",
        "timestamp",
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("Auth lifecycle & one-click unsubscribe endpoints", () => {
  beforeEach(() => {
    resetTokenStore();
    getSharedLocalEmailProvider().sent.length = 0;
    vi.stubEnv("EMAIL_PROVIDER", "local");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns identical generic confirmation for existing and non-existent emails on forgot-password", async () => {
    const existingRes = await forgotPasswordPost(
      new Request("http://localhost:3000/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email: "user@silentdiff.local",
          locale: "en",
        }),
      }),
    );

    const unknownRes = await forgotPasswordPost(
      new Request("http://localhost:3000/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email: "does-not-exist@example.com",
          locale: "en",
        }),
      }),
    );

    expect(existingRes.status).toBe(200);
    expect(unknownRes.status).toBe(200);

    const existingBody = (await existingRes.json()) as {
      ok: boolean;
      message: string;
    };
    const unknownBody = (await unknownRes.json()) as {
      ok: boolean;
      message: string;
    };
    expect(existingBody).toEqual(unknownBody);
    expect(existingBody.ok).toBe(true);

    // Only the existing user actually received an email
    const sent = getSharedLocalEmailProvider().sent;
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("user@silentdiff.local");
    expect(sent[0]?.text).toContain("/en/reset-password?token=");
  });

  it("keeps the reset response generic during a mail outage", async () => {
    const send = vi
      .spyOn(getSharedLocalEmailProvider(), "send")
      .mockRejectedValueOnce(new Error("Offline"));
    const request = async (email: string) =>
      forgotPasswordPost(
        new Request("https://example.com/api/auth/forgot-password", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ locale: "fr", email }),
        }),
      );
    try {
      const known = await request("user@silentdiff.local");
      const missing = await request("unknown@example.com");
      expect(known.status).toBe(200);
      expect(await known.json()).toEqual(await missing.json());
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      send.mockRestore();
    }
  });

  it("uses the emailed reset link to change the user's password", async () => {
    const registration = authenticateOrRegisterUser({
      email: "emailed-reset-target@example.com",
      password: "OldPassword!2026",
      mode: "register",
      displayName: "Emailed Reset Target",
      locale: "en",
    });
    expect(registration.ok).toBe(true);

    const forgotResponse = await forgotPasswordPost(
      new Request("http://localhost:3000/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email: "emailed-reset-target@example.com",
          locale: "en",
        }),
      }),
    );
    expect(forgotResponse.status).toBe(200);

    const resetEmail = getSharedLocalEmailProvider().sent.at(-1);
    expect(resetEmail?.to).toBe("emailed-reset-target@example.com");
    const resetUrl = resetEmail?.text.match(
      /https?:\/\/\S+\/reset-password\?token=\S+/,
    )?.[0];
    expect(resetUrl).toBeDefined();
    if (!resetUrl) {
      throw new Error("Reset email did not contain a reset URL.");
    }
    const token = new URL(resetUrl).searchParams.get("token");
    expect(token).toBeTruthy();

    const resetResponse = await resetPasswordPost(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          token,
          password: "NewPassword!2026",
          confirmPassword: "NewPassword!2026",
          locale: "en",
        }),
      }),
    );
    expect(resetResponse.status).toBe(200);
    expect(
      authenticateOrRegisterUser({
        email: "emailed-reset-target@example.com",
        password: "NewPassword!2026",
        mode: "login",
      }).ok,
    ).toBe(true);
    expect(
      authenticateOrRegisterUser({
        email: "emailed-reset-target@example.com",
        password: "OldPassword!2026",
        mode: "login",
      }).ok,
    ).toBe(false);
  });

  it("resets password in users table only, rejects replays, and never touches admins", async () => {
    const reg = authenticateOrRegisterUser({
      email: "reset-target@example.com",
      password: "OldPassword!2026",
      mode: "register",
      displayName: "Reset Target",
      locale: "en",
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const older = issueToken({
      purpose: "reset_password",
      userId: reg.user.id,
      email: reg.user.email,
      ttlMs: 3_600_000,
    });

    const issued = issueToken({
      purpose: "reset_password",
      userId: reg.user.id,
      email: reg.user.email,
      ttlMs: 3_600_000,
    });

    const resetRes = await resetPasswordPost(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          token: issued.rawToken,
          password: "NewPassword!2026",
          confirmPassword: "NewPassword!2026",
          locale: "en",
        }),
      }),
    );
    expect(resetRes.status).toBe(200);

    expect(getUserProfile(reg.user.id)?.emailVerifiedAt).toBeTruthy();
    expect(
      consumeToken({
        rawToken: older.rawToken,
        expectedPurpose: "reset_password",
      }),
    ).toBeNull();
    // New password works, old password rejected
    expect(
      authenticateOrRegisterUser({
        email: "reset-target@example.com",
        password: "NewPassword!2026",
        mode: "login",
      }).ok,
    ).toBe(true);
    expect(
      authenticateOrRegisterUser({
        email: "reset-target@example.com",
        password: "OldPassword!2026",
        mode: "login",
      }).ok,
    ).toBe(false);

    // Replay of the same token fails
    const replayRes = await resetPasswordPost(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          token: issued.rawToken,
          password: "AnotherPassword!2026",
          locale: "en",
        }),
      }),
    );
    expect(replayRes.status).toBe(400);

    // Attempting reset with an admin's ID must NEVER touch the admins table
    const adminToken = issueToken({
      purpose: "reset_password",
      userId: "adm_primary",
      email: "admin@silentdiff.local",
      ttlMs: 3_600_000,
    });
    const adminResetRes = await resetPasswordPost(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          token: adminToken.rawToken,
          password: "HijackAttempt!2026",
          locale: "en",
        }),
      }),
    );
    expect(adminResetRes.status).toBe(400);
    expect(
      authenticateAdmin("admin@silentdiff.local", "Admin!SilentDiff2026"),
    ).not.toBeNull();
  });

  it("requires matching signed-in user before consuming verify_email token and rejects replay", async () => {
    const issued = issueToken({
      purpose: "verify_email",
      userId: "usr_local_1",
      email: "user@silentdiff.local",
      ttlMs: 3_600_000,
    });
    const verifyUrl = `http://localhost:3000/api/auth/verify-email?token=${encodeURIComponent(issued.rawToken)}&locale=fr`;

    // 1. Unauthenticated -> redirects to login with safe next param, does NOT burn token
    const unauthRes = await verifyEmailGet(new Request(verifyUrl));
    expect(unauthRes.status).toBe(303);
    expect(unauthRes.headers.get("location")).toContain(
      "/fr/login?info=sign_in_to_verify&next=",
    );

    // 2. Different signed-in user -> rejected, does NOT burn token
    const now = Math.floor(Date.now() / 1000);
    const secret = loadConfig().sessionSecret;
    const otherCookie = signSessionToken(
      {
        userId: "usr_other",
        email: "other@example.com",
        role: "user",
        exp: now + 3600,
      },
      secret,
    );
    const wrongUserRes = await verifyEmailGet(
      new Request(verifyUrl, {
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(otherCookie)}`,
        },
      }),
    );
    expect(wrongUserRes.status).toBe(303);
    expect(wrongUserRes.headers.get("location")).toBe(
      `${loadConfig().appBaseUrl}/fr/app?error=invalid_verify_token`,
    );

    // 3. Matching signed-in user -> verifies once and redirects straight to /fr/app?verified=1
    const ownerCookie = signSessionToken(
      {
        userId: "usr_local_1",
        email: "user@silentdiff.local",
        role: "user",
        exp: now + 3600,
      },
      secret,
    );
    const okRes = await verifyEmailGet(
      new Request(verifyUrl, {
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(ownerCookie)}`,
        },
      }),
    );
    expect(okRes.status).toBe(303);
    expect(okRes.headers.get("location")).toBe(
      `${loadConfig().appBaseUrl}/fr/app?verified=1`,
    );

    // 4. Replay after verification -> rejected
    const replayRes = await verifyEmailGet(
      new Request(verifyUrl, {
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(ownerCookie)}`,
        },
      }),
    );
    expect(replayRes.status).toBe(303);
    expect(replayRes.headers.get("location")).toBe(
      `${loadConfig().appBaseUrl}/fr/app?error=invalid_verify_token`,
    );
  });

  it("supports one-click unsubscribe without login and rejects replays", async () => {
    const reg = authenticateOrRegisterUser({
      email: "unsub-target@example.com",
      password: "Password!2026",
      mode: "register",
      displayName: "Unsub Target",
      locale: "fr",
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    expect(getUserProfile(reg.user.id)?.emailAlertsEnabled).toBe(false);
    updateUserProfile({ userId: reg.user.id, emailAlertsEnabled: true });

    const issued = issueToken({
      purpose: "unsubscribe",
      userId: reg.user.id,
      email: reg.user.email,
      ttlMs: 3_600_000,
    });

    const url = `http://localhost:3000/api/unsubscribe?token=${encodeURIComponent(issued.rawToken)}&locale=fr`;
    const preview = unsubscribeGet(
      new Request(url, { headers: { purpose: "prefetch" } }),
    );
    expect(preview.status).toBe(200);
    expect(await preview.text()).toContain("Confirmer le désabonnement");
    expect(preview.headers.get("referrer-policy")).toBe("no-referrer");
    const empty = await unsubscribePost(new Request(url, { method: "POST" }));
    expect(empty.status).toBe(400);
    expect(getUserProfile(reg.user.id)?.emailAlertsEnabled).toBe(true);
    const oneClick = () =>
      unsubscribePost(
        new Request(url, {
          method: "POST",
          body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }),
        }),
      );
    const res = await oneClick();
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Désabonnement confirmé");
    expect(getUserProfile(reg.user.id)?.emailAlertsEnabled).toBe(false);
    expect((await oneClick()).status).toBe(400);
  });
});
