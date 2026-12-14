import { authDestination } from "@/application/auth-destination";
import { POST as demoLogin } from "@/app/api/auth/demo-login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as resetPassword } from "@/app/api/auth/reset-password/route";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  OAUTH_PKCE_COOKIE,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from "@/application/auth";
import { hashPassword, verifyPassword } from "@/application/passwords";
import {
  addUserSubscription,
  authenticateAdmin,
  authenticateOrRegisterUser,
  listSharedSources,
  listUserSubscriptions,
  mutateUserSubscription,
  toggleSharedSourceStatus,
} from "@/application/runtime-state";
import { POST as adminLogin } from "@/app/api/auth/admin-login/route";
import { GET as startContextOAuth } from "@/app/api/auth/context/start/route";
import { POST as userLogin } from "@/app/api/auth/request-link/route";

describe("Strict Admin/User Separation, Deduplication & Context.dev OAuth PKCE", () => {
  const sessionSecret = "test-session-secret-min-32-characters-long-1234";
  const adminKey = "test-operator-key-999";
  beforeEach(() => {
    const env = {
      NODE_ENV: "test",
      APP_BASE_URL: "http://localhost:3000",
      SESSION_SECRET: sessionSecret,
      ADMIN_ACCESS_KEY: adminKey,
      SILENTDIFF_DEMO_MODE: "true",
      CONTEXT_DEV_API_KEY: "ctxt_test_key_for_unit_tests",
    };
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    vi.stubEnv("CONTEXT_OAUTH_CLIENT_ID", undefined);
    vi.stubEnv("CONTEXT_OAUTH_CLIENT_SECRET", undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("hashes and verifies passwords with scrypt constant-time comparison", () => {
    const hashed = hashPassword("SuperSecret!2026");
    expect(hashed.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("SuperSecret!2026", hashed)).toBe(true);
    expect(verifyPassword("WrongPassword", hashed)).toBe(false);
  });

  it("enforces strictly separate admins and users tables with different credentials", () => {
    // Admin credentials work ONLY in admins table
    expect(
      authenticateAdmin("admin@silentdiff.local", "Admin!SilentDiff2026"),
    ).toBeTruthy();
    expect(
      authenticateAdmin("admin@silentdiff.local", "User!SilentDiff2026"),
    ).toBeNull();
    expect(
      authenticateAdmin("user@silentdiff.local", "User!SilentDiff2026"),
    ).toBeNull();

    // User credentials work ONLY in users table
    const okUser = authenticateOrRegisterUser({
      email: "user@silentdiff.local",
      password: "User!SilentDiff2026",
      mode: "login",
    });
    expect(okUser.ok).toBe(true);

    const adminInUserTable = authenticateOrRegisterUser({
      email: "admin@silentdiff.local",
      password: "Admin!SilentDiff2026",
      mode: "login",
    });
    expect(adminInUserTable.ok).toBe(false);
  });

  it("resumes a demo subscription once and respects an operator pause", () => {
    const page = {
      userId: "demo-pause",
      companyName: "Example",
      domain: "example.com",
      documentTitle: "Prices",
      sourceUrl: "https://example.com/plans",
    };
    const first = addUserSubscription(page);
    if (!first) throw new Error("Missing subscription");
    const change = (action: "pause" | "resume" | "renew") =>
      mutateUserSubscription({ userId: page.userId, id: first.id, action });
    expect(change("pause")?.status).toBe("paused");
    expect(addUserSubscription(page)).toMatchObject({
      id: first.id,
      status: "active",
      expiresAt: first.expiresAt,
    });
    expect(
      toggleSharedSourceStatus(first.sharedSourceId, true)?.subscriberCount,
    ).toBe(1);
    expect(listUserSubscriptions(page.userId)[0]?.monitoringStatus).toBe(
      "paused",
    );
    expect(addUserSubscription(page)).toBeNull();
    expect(change("renew")).toBeNull();
    expect(change("pause")?.status).toBe("paused");
    expect(change("resume")).toBeNull();
    toggleSharedSourceStatus(first.sharedSourceId, false);
    expect(change("resume")?.status).toBe("active");
  });

  it("starts new users with zero pre-filled subscriptions and deduplicates shared URLs globally", () => {
    expect(listUserSubscriptions("usr_local_1")).toHaveLength(0);

    const url = "https://linear.app/pricing";
    const subA = addUserSubscription({
      userId: "usr_dedup_a",
      companyName: "Linear",
      domain: "linear.app",
      documentTitle: "Pricing",
      category: "pricing",
      sourceUrl: url,
    });
    const subB = addUserSubscription({
      userId: "usr_dedup_b",
      companyName: "Linear",
      domain: "linear.app",
      documentTitle: "Pricing",
      category: "pricing",
      sourceUrl: url,
    });

    if (!subA || !subB) throw new Error("Missing subscriptions");
    expect(subA.sharedSourceId).toBe(subB.sharedSourceId);
    const shared = listSharedSources().find(
      (s) => s.id === subA.sharedSourceId,
    );
    expect(shared?.subscriberCount).toBe(2);
  });

  it("rejects privilege escalation via tampered session payload", () => {
    const secret = "test-session-secret-min-32-characters-long-1234";
    const now = Math.floor(Date.now() / 1000);
    const userToken = signSessionToken(
      {
        userId: "usr_alice",
        email: "alice@example.com",
        role: "user",
        exp: now + 3600,
      },
      secret,
    );

    const [, sig] = userToken.split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({
        userId: "usr_alice",
        email: "alice@example.com",
        role: "instance_admin",
        exp: now + 3600,
      }),
      "utf8",
    ).toString("base64url");

    expect(
      verifySessionToken(`${forgedPayload}.${sig}`, secret, now),
    ).toBeNull();
  });

  it("authenticates admin via email+password route and blocks invalid credentials", async () => {
    const badForm = new FormData();
    badForm.set("locale", "fr");
    badForm.set("email", "admin@silentdiff.local");
    badForm.set("password", "wrong-password");
    const badRes = await adminLogin(
      new Request("http://localhost:3000/api/auth/admin-login", {
        method: "POST",
        body: badForm,
      }),
    );
    expect(badRes.status).toBe(303);
    expect(badRes.headers.get("location")).toBe(
      "http://localhost:3000/fr/admin/login?error=invalid_credentials",
    );
    expect(badRes.headers.get("set-cookie")).toBeNull();

    const goodForm = new FormData();
    goodForm.set("locale", "fr");
    goodForm.set("email", "admin@silentdiff.local");
    goodForm.set("password", "Admin!SilentDiff2026");
    const goodRes = await adminLogin(
      new Request("http://localhost:3000/api/auth/admin-login", {
        method: "POST",
        body: goodForm,
      }),
    );
    expect(goodRes.status).toBe(303);
    expect(goodRes.headers.get("location")).toBe(
      "http://localhost:3000/fr/admin",
    );
    const setCookie = goodRes.headers.get("set-cookie") ?? "";
    const match = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
    expect(match).toBeTruthy();
    const verified = verifySessionToken(
      decodeURIComponent(match![1]!),
      sessionSecret,
      Math.floor(Date.now() / 1000),
    );
    expect(verified?.role).toBe("instance_admin");
  });

  it("authenticates user via email+password route and rejects admin credentials there", async () => {
    const adminAttempt = new FormData();
    adminAttempt.set("locale", "fr");
    adminAttempt.set("mode", "login");
    adminAttempt.set("email", "admin@silentdiff.local");
    adminAttempt.set("password", "Admin!SilentDiff2026");
    const blocked = await userLogin(
      new Request("http://localhost:3000/api/auth/request-link", {
        method: "POST",
        body: adminAttempt,
      }),
    );
    expect(blocked.status).toBe(303);
    expect(blocked.headers.get("location")).toContain(
      "error=invalid_credentials",
    );

    const okForm = new FormData();
    okForm.set("locale", "fr");
    okForm.set("mode", "login");
    okForm.set("email", "user@silentdiff.local");
    okForm.set("password", "User!SilentDiff2026");
    const okRes = await userLogin(
      new Request("http://localhost:3000/api/auth/request-link", {
        method: "POST",
        body: okForm,
      }),
    );
    expect(okRes.status).toBe(303);
    expect(okRes.headers.get("location")).toBe("http://localhost:3000/fr/app");
  });

  it("builds a valid PKCE S256 Context.dev OAuth URL when configured", async () => {
    vi.stubEnv("CONTEXT_OAUTH_CLIENT_ID", "ctxt_app_test123");
    vi.stubEnv("CONTEXT_OAUTH_CLIENT_SECRET", "ctxt_cs_secret456");

    const res = await startContextOAuth(
      new Request("http://localhost:3000/api/auth/context/start?locale=fr"),
    );
    expect(res.status).toBe(302);
    const authUrl = new URL(res.headers.get("location")!);
    expect(authUrl.origin).toBe("https://www.context.dev");
    expect(authUrl.searchParams.get("scope")).toBe("profile");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");

    const setCookie = res.headers.get("set-cookie") ?? "";
    const match = setCookie.match(new RegExp(`${OAUTH_PKCE_COOKIE}=([^;]+)`));
    const pkce = JSON.parse(decodeURIComponent(match![1]!)) as {
      state: string;
      codeVerifier: string;
    };
    const expectedChallenge = createHash("sha256")
      .update(pkce.codeVerifier, "utf8")
      .digest("base64url");
    expect(authUrl.searchParams.get("code_challenge")).toBe(expectedChallenge);
  });

  it("retains only validated actions across failed sign-in and preserves logout locale", async () => {
    const next = "/api/auth/verify-email?token=token123&locale=fr";
    const form = new FormData();
    form.set("locale", "fr");
    form.set("next", next);
    form.set("email", "user@silentdiff.local");
    form.set("password", "wrong-password");
    const post = () =>
      new Request("http://localhost:3000/api/auth/request-link", {
        method: "POST",
        body: form,
      });
    const invalid = await userLogin(post());
    expect(
      new URL(invalid.headers.get("location") ?? "").searchParams.get("next"),
    ).toBe(next);
    form.set("password", "User!SilentDiff2026");
    expect((await userLogin(post())).headers.get("location")).toBe(
      "http://localhost:3000" + next,
    );
    expect(authDestination("//example.com", "fr")).toBeNull();
    expect(authDestination("/fr/app/changes/nope", "fr")).toBeNull();
    expect(
      authDestination("/fr?company=stripe.com&categories=pricing,api", "fr"),
    ).toBe("/fr?company=stripe.com&categories=pricing%2Capi#explore");
    expect((await logout(post())).headers.get("location")).toBe(
      "http://localhost:3000/fr",
    );
  });

  it("keeps the reset token on an overlong password", async () => {
    const form = new FormData();
    form.set("locale", "fr");
    form.set("password", "a".repeat(129));
    form.set("token", "reset-token");
    const result = await resetPassword(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        body: form,
      }),
    );
    expect(result.headers.get("location")).toBe(
      "http://localhost:3000/fr/reset-password?token=reset-token&error=password_too_long",
    );
  });

  it("uses the seeded account in demo and disables both demo roles in production", async () => {
    const form = new FormData();
    const request = () =>
      new Request("http://localhost:3000/api/auth/demo-login", {
        method: "POST",
        body: form,
      });
    const response = await demoLogin(request());
    const cookie = response.headers
      .get("set-cookie")
      ?.split(";")[0]
      ?.split("=")[1];
    expect(
      verifySessionToken(cookie, sessionSecret, Math.floor(Date.now() / 1000))
        ?.userId,
    ).toBe("usr_local_1");
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "false");
    vi.stubEnv("CONTEXT_DEV_API_KEY", "local-test");
    vi.stubEnv("DATABASE_URL", "postgres://localhost/silentdiff_test");
    expect((await demoLogin(request())).status).toBe(403);
    form.set("role", "instance_admin");
    form.set("adminKey", adminKey);
    expect((await demoLogin(request())).status).toBe(403);
  });
});
