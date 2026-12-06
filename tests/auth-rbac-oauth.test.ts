import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from "@/application/auth";
import { GET as startContextOAuth, OAUTH_PKCE_COOKIE } from "@/app/api/auth/context/start/route";
import { POST as demoLogin } from "@/app/api/auth/demo-login/route";

describe("RBAC session integrity & Context.dev OAuth 2.0 PKCE", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_BASE_URL: "http://localhost:3000",
      SESSION_SECRET: "test-session-secret-min-32-characters-long-1234",
      ADMIN_ACCESS_KEY: "test-operator-key-999",
      SILENTDIFF_DEMO_MODE: "false",
      CONTEXT_DEV_API_KEY: "ctxt_test_key_for_unit_tests",
    };
    delete process.env.CONTEXT_OAUTH_CLIENT_ID;
    delete process.env.CONTEXT_OAUTH_CLIENT_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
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

    const verified = verifySessionToken(userToken, secret, now);
    expect(verified?.role).toBe("user");

    // Attempt to escalate role from "user" to "instance_admin" keeping original signature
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
    const forgedToken = `${forgedPayload}.${sig}`;

    expect(verifySessionToken(forgedToken, secret, now)).toBeNull();
  });

  it("redirects cleanly when CONTEXT_OAUTH_CLIENT_ID is not configured", async () => {
    const req = new Request("http://localhost:3000/api/auth/context/start?locale=fr");
    const res = await startContextOAuth(req);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/fr/login?error=context_oauth_not_configured",
    );
  });

  it("builds a valid PKCE S256 authorization URL and HttpOnly state cookie when configured", async () => {
    process.env.CONTEXT_OAUTH_CLIENT_ID = "ctxt_app_test123";
    process.env.CONTEXT_OAUTH_CLIENT_SECRET = "ctxt_cs_secret456";

    const req = new Request("http://localhost:3000/api/auth/context/start?locale=fr");
    const res = await startContextOAuth(req);
    expect(res.status).toBe(302);

    const location = res.headers.get("location");
    expect(location).toBeTruthy();
    const authUrl = new URL(location!);
    expect(authUrl.origin).toBe("https://www.context.dev");
    expect(authUrl.pathname).toBe("/oauth2/authorize");
    expect(authUrl.searchParams.get("response_type")).toBe("code");
    expect(authUrl.searchParams.get("client_id")).toBe("ctxt_app_test123");
    expect(authUrl.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/auth/context/callback",
    );
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authUrl.searchParams.get("scope")).toBe("profile monitors:read monitors:write");

    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${OAUTH_PKCE_COOKIE}=`);
    expect(setCookie.toLowerCase()).toContain("httponly");

    const match = setCookie.match(new RegExp(`${OAUTH_PKCE_COOKIE}=([^;]+)`));
    expect(match).toBeTruthy();
    const pkce = JSON.parse(decodeURIComponent(match![1]!)) as {
      state: string;
      codeVerifier: string;
      locale: string;
    };
    expect(pkce.locale).toBe("fr");
    expect(authUrl.searchParams.get("state")).toBe(pkce.state);

    const expectedChallenge = createHash("sha256")
      .update(pkce.codeVerifier, "utf8")
      .digest("base64url");
    expect(authUrl.searchParams.get("code_challenge")).toBe(expectedChallenge);
  });

  it("blocks admin login with wrong ADMIN_ACCESS_KEY and issues no session cookie", async () => {
    const form = new FormData();
    form.set("locale", "fr");
    form.set("role", "instance_admin");
    form.set("adminKey", "wrong-key");

    const req = new Request("http://localhost:3000/api/auth/demo-login", {
      method: "POST",
      body: form,
    });
    const res = await demoLogin(req);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/fr/admin/login?error=invalid_key",
    );
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("grants instance_admin session only with exact ADMIN_ACCESS_KEY", async () => {
    const form = new FormData();
    form.set("locale", "fr");
    form.set("role", "instance_admin");
    form.set("adminKey", "test-operator-key-999");

    const req = new Request("http://localhost:3000/api/auth/demo-login", {
      method: "POST",
      body: form,
    });
    const res = await demoLogin(req);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/fr/admin");

    const setCookie = res.headers.get("set-cookie") ?? "";
    const match = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
    expect(match).toBeTruthy();
    const verified = verifySessionToken(
      decodeURIComponent(match![1]!),
      process.env.SESSION_SECRET!,
      Math.floor(Date.now() / 1000),
    );
    expect(verified?.role).toBe("instance_admin");
    expect(verified?.email).toBe("admin@silentdiff.local");
  });

  it("blocks demo user login when DEMO_MODE is false", async () => {
    const form = new FormData();
    form.set("locale", "fr");
    form.set("role", "user");

    const req = new Request("http://localhost:3000/api/auth/demo-login", {
      method: "POST",
      body: form,
    });
    const res = await demoLogin(req);
    expect(res.status).toBe(403);
  });
});
