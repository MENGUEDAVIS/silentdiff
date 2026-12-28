import { PATCH as editSettings } from "@/app/api/admin/settings/route";
import { POST as adminLogin } from "@/app/api/auth/admin-login/route";
import {
  GET as adminProfile,
  PATCH as editAdmin,
} from "@/app/api/admin/profile/route";
import { GET as exportAccount } from "@/app/api/app/account/export/route";
import { POST as testAlert } from "@/app/api/app/profile/test-alert/route";
import {
  GET as getProfile,
  PATCH as updateProfile,
} from "@/app/api/app/profile/route";
import { GET as getWatches } from "@/app/api/app/subscriptions/route";
import { getSharedLocalEmailProvider } from "@/adapters/email";
import { POST as forgotPassword } from "@/app/api/auth/forgot-password/route";
import { POST as resetPassword } from "@/app/api/auth/reset-password/route";
import {
  POST as requestDeletion,
  DELETE as deleteAccount,
} from "@/app/api/app/account/route";
import { randomBytes, randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as oidc from "@/adapters/google-oidc";
import {
  GET as capability,
  POST as mobile,
} from "@/app/api/auth/google/mobile/route";
import { POST as start } from "@/app/api/auth/google/start/route";
import { GET as callback } from "@/app/api/auth/google/callback/route";
import { POST as nativeLogin } from "@/app/api/auth/request-link/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from "@/application/auth";
import { hashPassword } from "@/application/passwords";
import { sessionForConfig } from "@/application/request-session";
import { PostgresUserAuthStore } from "@/application/user-auth-store";
import { hashSingleUseToken } from "@/application/tokens";
import { loadConfig } from "@/config";
import { testDatabaseUrl } from "@/config/test-database";
import { runMigrations } from "@/db/migrate";
import { createDbPool, type DbPool } from "@/db/pool";
import { PostgresRepository } from "@/db/repository";
import { UserSessionStore } from "@/db/user-sessions";
import * as runtime from "@/db/runtime";

const database = testDatabaseUrl();
const origin = "https://silentdiff.example";
const flowCookie = "__Host-silentdiff_google";
const random = () => randomBytes(32).toString("base64url");

function post(
  path: string,
  data: Record<string, string>,
  cookie = "",
  referer = origin,
) {
  return new Request(origin + path, {
    method: "POST",
    headers: { origin: referer, cookie },
    body: new URLSearchParams(data),
  });
}

function destination(response: Response) {
  return new URL(response.headers.get("location") ?? "missing");
}

async function begin(mode = "login", session = "", next = "") {
  const response = await start(
    post("/api/auth/google/start", { locale: "fr", mode, next }, session),
  );
  const state = destination(response).searchParams.get("state");
  const value = response.cookies.get(flowCookie)?.value;
  if (!state || !value) throw new Error("Authorization did not start");
  const cookie = [flowCookie + "=" + value, session].filter(Boolean).join("; ");
  return { state, cookie, response };
}

function finish(flow: { state: string; cookie: string }, query = "code=local") {
  return callback(
    new Request(
      origin + "/api/auth/google/callback?state=" + flow.state + "&" + query,
      { headers: { cookie: flow.cookie } },
    ),
  );
}

function tokenOf(response: Awaited<ReturnType<typeof callback>>) {
  const token = response.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) throw new Error("Missing account session");
  return token;
}

describe.skipIf(!database)("Google routes and persistent accounts", () => {
  let db: DbPool, repo: PostgresRepository, identity: oidc.GoogleIdentity;
  const schema = "google_" + randomUUID().replaceAll("-", "");
  const secret = random();
  beforeAll(async () => {
    if (!database) throw new Error("Local test database required");
    const admin = createDbPool(database);
    try {
      await admin.query("CREATE SCHEMA " + schema);
    } finally {
      await admin.end();
    }
    const url = new URL(database);
    url.searchParams.set("options", "-csearch_path=" + schema);
    await runMigrations(url.href);
    expect(await runMigrations(url.href)).toEqual([]);
    db = createDbPool(url.href);
    repo = new PostgresRepository(db);
  });
  afterAll(async () => {
    await db?.end();
    if (!database) return;
    const admin = createDbPool(database);
    try {
      await admin.query("DROP SCHEMA " + schema + " CASCADE");
    } finally {
      await admin.end();
    }
  });
  beforeEach(() => {
    for (const [key, value] of Object.entries({
      APP_BASE_URL: origin,
      SESSION_SECRET: secret,
      CONTEXT_DEV_API_KEY: "local-only",
      DATABASE_URL: database,
      SILENTDIFF_DEMO_MODE: "false",
      ENABLE_GOOGLE_OAUTH: "true",
      GOOGLE_OAUTH_CLIENT_ID: "local.apps.googleusercontent.com",
      GOOGLE_OAUTH_CLIENT_SECRET: random(),
      EMAIL_PROVIDER: "local",
    }))
      vi.stubEnv(key, value);
    vi.spyOn(runtime, "getRuntimePostgresRepository").mockReturnValue(repo);
    identity = {
      subject: randomUUID(),
      email: randomUUID() + "@example.test",
      name: "Local reader",
      authoritative: true,
      picture: "https://lh3.googleusercontent.com/a/test=s96-c",
    };
    vi.spyOn(oidc, "exchangeGoogleCode").mockImplementation(
      async () => identity,
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  async function existing(verified = true) {
    const password = random();
    const user = await repo.createUser({
      email: identity.email,
      displayName: "Existing reader",
      passwordHash: hashPassword(password),
      emailVerified: verified,
      preferredLocale: "en",
      alertLanguage: "en",
      emailAlertsEnabled: false,
    });
    const login = await nativeLogin(
      post("/api/auth/request-link", {
        mode: "login",
        locale: "en",
        email: identity.email,
        password,
      }),
    );
    const token = tokenOf(login);
    return {
      user,
      session: SESSION_COOKIE_NAME + "=" + token,
      password,
      token,
    };
  }

  const mobilePath = "/api/auth/google/mobile";
  const android = "android.apps.googleusercontent.com";
  const mobileStart = { phase: "start", mode: "register", locale: "fr" };
  async function beginAndroid(mode = "register") {
    const response = await mobile(post(mobilePath, { ...mobileStart, mode }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.has("set-cookie")).toBe(false);
    const data: unknown = await response.json();
    if (
      !data ||
      typeof data !== "object" ||
      !("nonce" in data) ||
      typeof data.nonce !== "string"
    )
      throw new Error("Missing Android nonce");
    expect(Object.keys(data).sort()).toEqual(["clientId", "nonce"]);
    expect(/^[A-Za-z0-9_-]{43}$/.test(data.nonce)).toBe(true);
    return {
      phase: "finish",
      mode,
      locale: "fr",
      nonce: data.nonce,
      idToken: random(),
    };
  }

  it("reports Android configuration without starting a flow or issuing a session", async () => {
    const beginFlow = vi.spyOn(repo.google, "beginAndroid");
    async function probe(available: boolean) {
      const res = capability();
      expect(res.status).toBe(available ? 200 : 503);
      expect(res.headers.get("cache-control")).toContain("no-store");
      expect(res.headers.has("set-cookie")).toBe(false);
      expect(await res.json()).toEqual({ available });
    }
    for (const id of ["", "invalid", "local.apps.googleusercontent.com"]) {
      vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", id);
      await probe(false);
    }
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", android);
    await probe(true);
    vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
    await probe(false);
    vi.stubEnv("APP_BASE_URL", origin);
    vi.stubEnv("ENABLE_GOOGLE_OAUTH", "false");
    await probe(false);
    vi.stubEnv("ENABLE_GOOGLE_OAUTH", "invalid");
    await probe(false);
    expect(beginFlow).not.toHaveBeenCalled();
  });

  it("disables Android OAuth without explicit configuration and rejects bad origins, cookies and malformed requests", async () => {
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", "");
    const attempt = () => mobile(post(mobilePath, mobileStart));
    expect((await attempt()).status).toBe(503);
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", "local.apps.googleusercontent.com");
    expect((await attempt()).status).toBe(503);
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", android);
    expect(
      (await mobile(post(mobilePath, mobileStart, "", "https://other.example")))
        .status,
    ).toBe(403);
    expect((await mobile(post(mobilePath, mobileStart, "a=b"))).status).toBe(
      403,
    );
    const malformed: Record<string, string>[] = [
      { mode: "link" },
      { locale: "invalid" },
      { other: "extra" },
      { phase: "finish" },
      { idToken: "x".repeat(21000) },
    ];
    for (const extra of malformed) {
      expect(
        (await mobile(post(mobilePath, { ...mobileStart, ...extra }))).status,
      ).toBe(400);
    }
    const body = new URLSearchParams(mobileStart);
    body.append("mode", "login");
    expect(
      (
        await mobile(
          new Request(origin + mobilePath, {
            method: "POST",
            headers: { origin },
            body,
          }),
        )
      ).status,
    ).toBe(400);
  });

  it("limits parallel Android challenges per network without affecting web or charging for a probe", async () => {
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", android);
    const attempt = (ip = "192.0.2.1") => {
      const request = post(mobilePath, mobileStart);
      request.headers.set("x-forwarded-for", ip);
      return mobile(request);
    };
    const replies = await Promise.all(
      Array.from({ length: 31 }, () => attempt()),
    );
    expect(replies.filter((r) => r.status === 200)).toHaveLength(30);
    const denied = replies.find((r) => r.status === 429);
    expect(denied?.headers.get("retry-after")).toBe("60");
    expect(denied?.headers.has("set-cookie")).toBe(false);
    expect((await attempt("192.0.2.2")).status).toBe(200);
    expect(capability().status).toBe(200);
    expect((await begin()).response.status).toBe(303);
    await db.query(
      "UPDATE google_oauth_flows SET expires_at=NOW()-INTERVAL '1 second' WHERE fingerprint LIKE 'android-rate:%'",
    );
    expect((await attempt()).status).toBe(200);
  });

  it("binds Android consent to mode and language, consumes once and issues a revocable account session", async () => {
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", android);
    const verify = vi
      .spyOn(oidc, "verifyGoogleIdToken")
      .mockResolvedValue(identity);
    const finish = await beginAndroid();
    for (const patch of [{ mode: "login" }, { locale: "en" }]) {
      expect(
        (await mobile(post(mobilePath, { ...finish, ...patch }))).status,
      ).toBe(403);
    }
    expect(verify.mock.calls.length).toBe(0);
    const replies = await Promise.all([
      mobile(post(mobilePath, finish)),
      mobile(post(mobilePath, finish)),
    ]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 403]);
    expect(verify.mock.calls.length).toBe(1);
    const args = verify.mock.calls[0];
    expect(
      args?.[2] === finish.nonce &&
        args[0] === finish.idToken &&
        args[5] === android,
    ).toBe(true);
    const success = replies.find((r) => r.status === 200);
    if (!success) throw new Error("Missing successful registration");
    expect(await success.json()).toEqual({
      ok: true,
      profileId: (await repo.findUserByEmail(identity.email))?.id,
    });
    const cookie = success.cookies.get(SESSION_COOKIE_NAME);
    expect(cookie?.httpOnly && cookie.secure && cookie.maxAge === 43200).toBe(
      true,
    );
    const token = tokenOf(success);
    expect((await sessionForConfig(token, loadConfig()))?.role).toBe("user");
    await logout(
      post("/api/auth/logout", {}, SESSION_COOKIE_NAME + "=" + token),
    );
    expect((await sessionForConfig(token, loadConfig())) === null).toBe(true);
    expect(
      (await mobile(post(mobilePath, await beginAndroid("login")))).status,
    ).toBe(200);
  });

  it("uses the linked web profile on Android, with independent session revocation and expiry", async () => {
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", android);
    vi.spyOn(oidc, "verifyGoogleIdToken").mockResolvedValue(identity);
    const web = tokenOf(await finish(await begin("register")));
    const response = await mobile(
      post(mobilePath, await beginAndroid("login")),
    );
    const native = tokenOf(response);
    const config = loadConfig();
    const expected = await repo.findUserByEmail(identity.email);
    if (!expected) throw new Error("Missing web account");
    expect(await response.json()).toEqual({ ok: true, profileId: expected.id });
    const profile = (token: string) =>
      getProfile(
        new Request(origin + "/api/app/profile", {
          headers: { origin, cookie: SESSION_COOKIE_NAME + "=" + token },
        }),
      );
    for (const token of [web, native]) {
      expect((await sessionForConfig(token, config))?.userId).toBe(expected.id);
      expect(await (await profile(token)).json()).toMatchObject({
        profile: { id: expected.id, email: identity.email },
      });
    }
    expect(
      (
        await db.query("SELECT id FROM users WHERE google_user_id=$1", [
          identity.subject,
        ])
      ).rowCount,
    ).toBe(1);
    expect(await repo.listUserSubscriptions(expected.id)).toHaveLength(0);
    await logout(
      post("/api/auth/logout", {}, SESSION_COOKIE_NAME + "=" + native),
    );
    expect((await profile(native)).status).toBe(403);
    expect((await profile(web)).status).toBe(200);
    await db.query(
      "UPDATE sessions SET expires_at=NOW()-INTERVAL '1 minute' WHERE user_id=$1",
      [expected.id],
    );
    expect((await profile(web)).status).toBe(403);
  });

  it("verifies a third-party mailbox only on first registration and reuses its linked Google account", async () => {
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", android);
    identity.authoritative = false;
    vi.spyOn(oidc, "verifyGoogleIdToken").mockResolvedValue(identity);
    const first = await mobile(post(mobilePath, await beginAndroid()));
    const user = await repo.findUserByEmail(identity.email);
    expect(await first.json()).toEqual({
      ok: true,
      verification: "sent",
      profileId: user?.id,
    });
    expect(user?.emailVerified).toBe(false);
    const again = await mobile(post(mobilePath, await beginAndroid()));
    expect(await again.json()).toEqual({ ok: true, profileId: user?.id });
    expect(
      (await sessionForConfig(tokenOf(again), loadConfig()))?.userId ===
        user?.id,
    ).toBe(true);
  });

  it("reports Google key unavailability without issuing a session or allowing reuse", async () => {
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", android);
    vi.spyOn(oidc, "verifyGoogleIdToken").mockRejectedValue(
      new oidc.GoogleKeysUnavailable(),
    );
    const finish = await beginAndroid();
    const failed = await mobile(post(mobilePath, finish));
    expect(failed.status).toBe(503);
    expect(failed.headers.has("set-cookie")).toBe(false);
    expect((await mobile(post(mobilePath, finish))).status).toBe(403);
  });

  it("does not create an account on login, link by email or reuse a failed Android attempt", async () => {
    vi.stubEnv("GOOGLE_ANDROID_CLIENT_ID", android);
    const verify = vi
      .spyOn(oidc, "verifyGoogleIdToken")
      .mockResolvedValue(identity);
    const first = await beginAndroid("login");
    verify.mockRejectedValueOnce(new Error("provider rejected token"));
    for (const input of [first, first, await beginAndroid("login")]) {
      const reply = await mobile(post(mobilePath, input));
      expect(reply.status).toBe(403);
      expect(reply.headers.has("set-cookie")).toBe(false);
    }
    expect(verify.mock.calls.length).toBe(2);
    await existing();
    const conflict = await mobile(post(mobilePath, await beginAndroid()));
    expect(conflict.status).toBe(409);
    expect(conflict.headers.has("set-cookie")).toBe(false);
  });

  it("keeps operator sessions separate, revokes individual logouts and closes every device on recovery", async () => {
    const email = randomUUID() + "@example.test",
      password = random(),
      next = random();
    const operator = await repo.createAdmin({
      id: randomUUID(),
      email,
      displayName: "Operator",
      passwordHash: hashPassword(password),
    });
    const login = async (value: string) =>
      tokenOf(
        await adminLogin(
          post("/api/auth/admin-login", { email, password: value }),
        ),
      );
    const request = (token: string, body?: unknown) =>
      new Request(origin + "/api/admin/profile", {
        method: body ? "PATCH" : "GET",
        headers: {
          origin,
          cookie: SESSION_COOKIE_NAME + "=" + token,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
    const first = await login(password),
      second = await login(password);
    const legacy = signSessionToken(
      {
        userId: operator.id,
        email,
        role: "instance_admin",
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      secret,
    );
    expect((await adminProfile(request(legacy))).status).toBe(403);
    expect(
      (await editAdmin(request(first, { displayName: "New operator name" })))
        .status,
    ).toBe(200);
    const changeSettings = (currentPassword?: string) =>
      editSettings(
        request(first, { allowPublicSignups: false, currentPassword }),
      );
    const log = async () =>
      (
        await db.query(
          "SELECT metadata_json FROM audit_events WHERE actor_id=$1 AND action='admin.settings_changed'",
          [operator.id],
        )
      ).rows;
    expect((await changeSettings()).status).toBe(403);
    expect((await changeSettings(random())).status).toBe(403);
    expect(await log()).toEqual([]);
    expect((await changeSettings(password)).status).toBe(200);
    expect(await log()).toEqual([
      { metadata_json: { fields: ["allowPublicSignups"] } },
    ]);
    await repo.updateInstanceSettings({ allowPublicSignups: true });
    const expired = await login(password);
    await db.query(
      "UPDATE admin_sessions SET expires_at=now() WHERE token_hash=$1",
      [hashSingleUseToken(expired)],
    );
    expect((await adminProfile(request(expired))).status).toBe(403);
    const reader = await existing();
    expect((await adminProfile(request(reader.token))).status).toBe(403);
    expect((await getProfile(request(first))).status).toBe(403);
    expect((await adminProfile(request(first))).status).toBe(200);
    await logout(
      post("/api/auth/logout", {}, SESSION_COOKIE_NAME + "=" + first),
    );
    expect((await adminProfile(request(first))).status).toBe(403);
    expect((await adminProfile(request(second))).status).toBe(200);
    await expect(
      repo.updateInstanceSettings(
        { allowPublicSignups: false },
        {
          id: operator.id,
          passwordHash: operator.passwordHash,
          tokenHash: hashSingleUseToken(first),
        },
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await log()).toHaveLength(1);
    const third = await login(password);
    expect(
      (
        await editAdmin(
          request(second, { currentPassword: random(), newPassword: next }),
        )
      ).status,
    ).toBe(400);
    expect((await adminProfile(request(third))).status).toBe(200);
    const result = await editAdmin(
      request(second, { currentPassword: password, newPassword: next }),
    );
    expect(result.status).toBe(200);
    expect(result.cookies.get(SESSION_COOKIE_NAME)?.maxAge).toBe(0);
    for (const token of [second, third])
      expect((await adminProfile(request(token))).status).toBe(403);
    const fresh = await login(next);
    await repo.updateAdminProfile({
      adminId: operator.id,
      passwordHash: hashPassword(random()),
    });
    expect((await adminProfile(request(fresh))).status).toBe(403);
    expect((await sessionForConfig(reader.token, loadConfig()))?.userId).toBe(
      reader.user.id,
    );
    const audit = await db.query<{ action: string }>(
      "SELECT action FROM audit_events WHERE target_id=$1",
      [operator.id],
    );
    expect(audit.rows.map((r) => r.action).sort()).toEqual([
      "admin.credentials_changed",
      "admin.credentials_changed",
      "admin.login",
      "admin.login",
      "admin.login",
      "admin.login",
      "admin.login",
      "admin.logout",
    ]);
  });

  it("rotates a password session, expires previous devices, legacy cookies and recovery links", async () => {
    const { user, password, token, session } = await existing();
    const second = tokenOf(
      await nativeLogin(
        post("/api/auth/request-link", {
          mode: "login",
          locale: "en",
          email: identity.email,
          password,
        }),
      ),
    );
    const legacy = signSessionToken(
      {
        role: "user",
        userId: user.id,
        email: identity.email,
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      secret,
    );
    const check = (value: string) => sessionForConfig(value, loadConfig());
    expect(await check(legacy)).toBeTruthy();
    const hash = hashSingleUseToken(random());
    await repo.storeAuthToken({
      userId: user.id,
      tokenHash: hash,
      purpose: "reset_password",
      expiresAtIso: new Date(Date.now() + 60_000).toISOString(),
    });
    const edit = (currentPassword: string) =>
      updateProfile(
        new Request(origin + "/api/app/profile", {
          method: "PATCH",
          headers: {
            origin,
            cookie: session,
            "content-type": "application/json",
          },
          body: JSON.stringify({ currentPassword, newPassword: random() }),
        }),
      );
    expect((await edit(random())).status).toBe(400);
    expect(await check(second)).toBeTruthy();
    const updated = await edit(password);
    expect(updated.status).toBe(200);
    const next = tokenOf(updated);
    expect((await check(next))?.userId).toBe(user.id);
    for (const old of [token, second, legacy])
      expect(await check(old)).toBeNull();
    expect(
      await repo.resetPasswordWithAuthToken(
        hash,
        hashPassword(random()),
        new Date().toISOString(),
      ),
    ).toBeNull();
    expect((await check(next))?.userId).toBe(user.id);
  });

  it("rolls back a password change and revocations when the new session cannot be stored", async () => {
    const { user, password, token } = await existing();
    const auth = new PostgresUserAuthStore(repo);
    await expect(
      auth.updateUserProfile({
        userId: user.id,
        currentPassword: password,
        newPassword: random(),
        rotate: async () => {
          throw Error("session unavailable");
        },
      }),
    ).rejects.toThrow("session unavailable");
    expect((await sessionForConfig(token, loadConfig()))?.userId).toBe(user.id);
    expect(
      (await repo.findUserById(user.id))?.passwordHash === user.passwordHash,
    ).toBe(true);
  });

  it("scopes profile writes to the signed-in owner and keeps responses private", async () => {
    const { session, user } = await existing();
    const other = await repo.createUser({
      email: random() + "@example.org",
      displayName: "Second reader",
      emailVerified: true,
    });
    const url = origin + "/api/app/profile";
    const edit = (data: unknown, site = origin) =>
      updateProfile(
        new Request(url, {
          method: "PATCH",
          headers: {
            cookie: session,
            origin: site,
            "Content-Type": "application/json; charset=utf-8",
          },
          body: JSON.stringify(data),
        }),
      );
    expect(
      (await edit({ displayName: "Reader" }, "https://other.example")).status,
    ).toBe(403);
    expect(
      (await edit({ displayName: "Reader", userId: other.id })).status,
    ).toBe(400);
    const response = await edit({ displayName: "Reader" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const read = await getProfile(
      new Request(url, { headers: { cookie: session } }),
    );
    expect(read.headers.get("cache-control")).toContain("no-store");
    const { profile } = await read.json();
    expect(profile).toMatchObject({ id: user.id, displayName: "Reader" });
    expect(profile).not.toHaveProperty("passwordHash");
    expect((await repo.findUserById(other.id))?.displayName).toBe(
      "Second reader",
    );
  });

  it("reads the incoming session in the account APIs and sends a test only to its verified owner", async () => {
    const { session, user } = await existing();
    const req = (path: string) =>
      new Request(origin + path, { headers: { cookie: session } });
    expect((await getProfile(req("/api/app/profile"))).status).toBe(200);
    expect((await getWatches(req("/api/app/subscriptions"))).status).toBe(200);
    const mailbox = getSharedLocalEmailProvider();
    const before = mailbox.sent.length;
    const send = (cookie: string, body: unknown = {}, site = origin) =>
      testAlert(
        new Request(origin + "/api/app/profile/test-alert", {
          method: "POST",
          headers: { origin: site, cookie, "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    expect((await send("")).status).toBe(401);
    expect((await send(session, {}, "https://other.example")).status).toBe(403);
    expect((await send(session, { to: "stranger@example.test" })).status).toBe(
      400,
    );
    expect(mailbox.sent).toHaveLength(before);
    const response = await send(session);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ delivery: "local" });
    expect(mailbox.sent[before]?.to).toBe(user.email);
    expect((await send(session)).status).toBe(429);
    expect((await repo.findUserById(user.id))?.emailAlertsEnabled).toBe(false);
    await logout(post("/api/auth/logout", {}, session));
    expect((await send(session)).status).toBe(401);
    expect(mailbox.sent).toHaveLength(before + 1);
  });

  async function recover(userId: string) {
    const hash = hashSingleUseToken(random());
    await repo.storeAuthToken({
      userId,
      tokenHash: hash,
      purpose: "reset_password",
      expiresAtIso: new Date(Date.now() + 60_000).toISOString(),
    });
    await repo.resetPasswordWithAuthToken(
      hash,
      hashPassword(random()),
      new Date().toISOString(),
    );
  }

  it("binds the request to a browser, handles cancellation and consumes the state once", async () => {
    const target = "/fr/app/changes/" + randomUUID();
    const flow = await begin("register", "", target);
    expect(flow.response.cookies.get(flowCookie)).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    expect(flow.response.headers.get("cache-control")).toBe("no-store");
    expect(flow.response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(destination(flow.response).searchParams.has("next")).toBe(false);
    for (const invalid of [
      { ...flow, state: random() },
      { ...flow, cookie: "" },
      { ...flow, cookie: flow.cookie + "x" },
    ]) {
      const result = await finish(invalid);
      expect(destination(result).searchParams.get("error")).toBe(
        "google_invalid",
      );
      expect(result.cookies.get(SESSION_COOKIE_NAME)).toBeUndefined();
    }
    const cancelled = await finish(
      flow,
      "error=access_denied&error_description=private",
    );
    expect(destination(cancelled).pathname).toBe("/fr/login");
    expect(Object.fromEntries(destination(cancelled).searchParams)).toEqual({
      mode: "register",
      error: "google_cancelled",
      next: target,
    });
    expect(cancelled.cookies.get(flowCookie)?.maxAge).toBe(0);
    expect(destination(await finish(flow)).searchParams.get("error")).toBe(
      "google_invalid",
    );
    expect(oidc.exchangeGoogleCode).not.toHaveBeenCalled();
  });

  it("keeps the current tab usable after a callback for an older request", async () => {
    const first = await begin(),
      second = await begin();
    const response = await finish({
      state: first.state,
      cookie: second.cookie,
    });
    expect(response.cookies.get(flowCookie)).toBeUndefined();
    expect(destination(await finish(second)).pathname).toBe("/fr/app");
  });

  it("rejects expired flows, cross-origin linking and ambiguous codes without an exchange", async () => {
    expect(
      (
        await start(
          post(
            "/api/auth/google/start",
            { mode: "link" },
            "",
            "https://other.example",
          ),
        )
      ).status,
    ).toBe(403);
    const flow = await begin();
    await db.query(
      "UPDATE google_oauth_flows SET expires_at=NOW()-INTERVAL '1 second'",
    );
    for (const response of [
      await finish(flow),
      await finish(await begin(), "code=a&code=b"),
      await finish(await begin(), "error=server_error"),
      await finish(await begin(), "code=x&iss=https://issuer.example"),
    ]) {
      expect(destination(response).searchParams.get("error")).toBe(
        "google_invalid",
      );
    }
    expect(oidc.exchangeGoogleCode).not.toHaveBeenCalled();
  });

  it("creates exactly one profile under concurrent sign-in and ignores external next URLs", async () => {
    const flows = await Promise.all(
      Array.from({ length: 6 }, () => begin("register", "", "//evil.example")),
    );
    const responses = await Promise.all(flows.map((flow) => finish(flow)));
    const ids = new Set<string>();
    for (const response of responses) {
      expect(destination(response).href).toBe(origin + "/fr/app");
      const token = tokenOf(response);
      const session = await sessionForConfig(token, loadConfig());
      if (!session) throw new Error("Login failed");
      expect(session.role).toBe("user");
      ids.add(session.userId);
      expect(response.cookies.get(SESSION_COOKIE_NAME)).toMatchObject({
        path: "/",
        sameSite: "lax",
        secure: true,
        httpOnly: true,
        maxAge: 43200,
      });
      expect(verifySessionToken(token, secret, session.exp)).toBeNull();
    }
    expect(ids.size).toBe(1);
    const account = await repo.findUserByEmail(identity.email);
    expect(account).toMatchObject({
      displayName: identity.name,
      emailVerified: true,
      passwordHash: null,
      googleLinked: true,
      googlePictureUrl: identity.picture,
    });
    expect(account?.emailVerifiedAt).toBeTruthy();
    const profile = await new PostgresUserAuthStore(repo).findUserByEmail(
      identity.email,
    );
    expect(profile?.hasPassword).toBe(false);
    expect(JSON.stringify(profile)).not.toContain(identity.subject);
    expect(
      await repo.authenticateContextUser({
        ...identity,
        displayName: "Other",
        locale: "fr",
      }),
    ).toBeNull();
  });

  it("links only from a verified session, preserving passwords, preferences, subscriptions and owner", async () => {
    const { user, session, token, password } = await existing();
    const source = randomUUID();
    await db.query(
      "INSERT INTO shared_sources(id,company_name,domain,document_title,category,canonical_url) VALUES($1,'Local','example.test','Policy','privacy','https://example.test/privacy')",
      [source],
    );
    await db.query(
      "INSERT INTO user_subscriptions(user_id,shared_source_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')",
      [user.id, source],
    );
    const before = await repo.listUserSubscriptions(user.id);
    expect(before).toHaveLength(1);
    expect(
      destination(await finish(await begin())).searchParams.get("error"),
    ).toBe("google_link_required");
    const flow = await begin("link", session);
    const swapped = await finish({
      ...flow,
      cookie: flow.cookie.replace(session, ""),
    });
    expect(destination(swapped).searchParams.get("error")).toBe(
      "google_invalid",
    );
    const linked = await finish(flow);
    expect(destination(linked).href).toBe(origin + "/fr/app?tab=profile");
    expect(await sessionForConfig(token, loadConfig())).toBeNull();
    const current = await sessionForConfig(tokenOf(linked), loadConfig());
    expect(current?.userId).toBe(user.id);
    expect(await repo.findUserById(user.id)).toMatchObject({
      passwordHash: user.passwordHash,
      displayName: "Existing reader",
      alertLanguage: "en",
      emailAlertsEnabled: false,
      googleLinked: true,
    });
    expect(await repo.listUserSubscriptions(user.id)).toEqual(before);
    const local = await new PostgresUserAuthStore(repo).authenticateOrRegister({
      email: user.email,
      password,
      mode: "login",
    });
    expect(local.ok).toBe(true);
    const target = "/fr/app/changes/" + randomUUID();
    const next = await finish(await begin("login", "", target));
    expect(destination(next).href).toBe(origin + target);
    expect((await sessionForConfig(tokenOf(next), loadConfig()))?.userId).toBe(
      user.id,
    );
    await recover(user.id);
    expect(await sessionForConfig(tokenOf(next), loadConfig())).toBeNull();
    expect((await repo.findUserById(user.id))?.googleLinked).toBe(true);
  });

  it("preserves the existing Context identity and rejects a different subject after linking Google", async () => {
    const { user, session } = await existing();
    const context = {
      subject: randomUUID(),
      email: user.email,
      displayName: "Context reader",
      locale: "en" as const,
    };
    expect((await repo.authenticateContextUser(context))?.id).toBe(user.id);
    const linked = await finish(await begin("link", session));
    expect(
      (await sessionForConfig(tokenOf(linked), loadConfig()))?.userId,
    ).toBe(user.id);
    expect(await repo.authenticateContextUser(context)).toMatchObject({
      id: user.id,
      googleLinked: true,
      displayName: user.displayName,
    });
    expect(
      await repo.authenticateContextUser({ ...context, subject: randomUUID() }),
    ).toBeNull();
  });

  it("does not leave a provisional Google identity attached after recovery of an unverified mailbox", async () => {
    identity.authoritative = false;
    const token = tokenOf(await finish(await begin()));
    const user = await repo.findUserByEmail(identity.email);
    if (!user) throw new Error("Missing new profile");
    expect(user.emailVerified).toBe(false);
    await recover(user.id);
    expect(await sessionForConfig(token, loadConfig())).toBeNull();
    await repo.markUserEmailVerified(user.id);
    expect(await repo.findUserById(user.id)).toMatchObject({
      googleLinked: false,
      googlePictureUrl: null,
    });
    const result = await finish(await begin());
    expect(destination(result).searchParams.get("error")).toBe(
      "google_link_required",
    );
    expect(result.cookies.get(SESSION_COOKIE_NAME)).toBeUndefined();
  });

  it("allows only one exchange for a repeated callback and revokes the resulting session on logout", async () => {
    const flow = await begin();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => finish(flow)),
    );
    expect(oidc.exchangeGoogleCode).toHaveBeenCalledTimes(1);
    const success = results.filter((r) => r.cookies.has(SESSION_COOKIE_NAME));
    expect(success).toHaveLength(1);
    const token = tokenOf(success[0]!);
    expect(await sessionForConfig(token, loadConfig())).toBeTruthy();
    const response = await logout(
      post(
        "/api/auth/logout",
        { locale: "fr" },
        SESSION_COOKIE_NAME + "=" + token,
      ),
    );
    expect(destination(response).href).toBe(origin + "/fr");
    expect(response.cookies.get(SESSION_COOKIE_NAME)?.maxAge).toBe(0);
    expect(response.cookies.get(flowCookie)?.maxAge).toBe(0);
    expect(await sessionForConfig(token, loadConfig())).toBeNull();
  });

  it("rejects suspended users, changed email addresses and competing Google subjects", async () => {
    const session = tokenOf(await finish(await begin()));
    const email = identity.email,
      subject = identity.subject;
    identity.subject = randomUUID();
    expect(
      destination(await finish(await begin())).searchParams.get("error"),
    ).toBe("google_account_unavailable");
    identity.subject = subject;
    identity.email = randomUUID() + "@example.test";
    expect(
      destination(await finish(await begin())).searchParams.get("error"),
    ).toBe("google_account_unavailable");
    expect(await repo.findUserByEmail(identity.email)).toBeNull();
    identity.email = email;
    await db.query(
      "UPDATE users SET status='suspended' WHERE email_normalized=$1",
      [email],
    );
    expect(
      destination(await finish(await begin())).searchParams.get("error"),
    ).toBe("google_account_unavailable");
    expect(await sessionForConfig(session, loadConfig())).toBeNull();
  });

  it("does not create a second profile when linking with another mailbox", async () => {
    const { session, user } = await existing();
    identity.email = randomUUID() + "@example.test";
    const rejected = await finish(await begin("link", session));
    expect(destination(rejected).searchParams.get("error")).toBe(
      "google_account_unavailable",
    );
    expect(await repo.findUserByEmail(identity.email)).toBeNull();
    expect((await repo.findUserById(user.id))?.googleLinked).toBe(false);
  });

  it("blocks unverified and operator linking and asks legacy sessions to sign in again", async () => {
    const { user, session } = await existing(false);
    const request = (cookie: string) =>
      start(
        post("/api/auth/google/start", { locale: "fr", mode: "link" }, cookie),
      );
    expect(destination(await request(session)).searchParams.get("error")).toBe(
      "google_account_unavailable",
    );
    for (const role of ["user", "instance_admin"] as const) {
      const legacy = signSessionToken(
        {
          role,
          userId: user.id,
          email: user.email,
          exp: Math.floor(Date.now() / 1000) + 500,
        },
        secret,
      );
      const target = destination(
        await request(SESSION_COOKIE_NAME + "=" + legacy),
      );
      expect(target.searchParams.get("error")).toBe("google_sign_in_again");
      expect(target.searchParams.get("next")).toBe("/fr/app?tab=profile");
    }
    expect(oidc.exchangeGoogleCode).not.toHaveBeenCalled();
  });

  it("refuses a revoked linking session before the token exchange", async () => {
    const { session } = await existing();
    const flow = await begin("link", session);
    await logout(post("/api/auth/logout", { locale: "fr" }, session));
    expect(destination(await finish(flow)).searchParams.get("error")).toBe(
      "google_invalid",
    );
    expect(oidc.exchangeGoogleCode).not.toHaveBeenCalled();
  });

  it("rolls back linking when session rotation fails, without exposing error details", async () => {
    const { session, user, token } = await existing();
    const flow = await begin("link", session);
    vi.spyOn(UserSessionStore.prototype, "revoke").mockRejectedValueOnce(
      new Error("private failure details"),
    );
    const result = await finish(flow);
    expect(destination(result).searchParams.get("error")).toBe("google_failed");
    expect(destination(result).href).not.toContain("private");
    expect(result.cookies.get(SESSION_COOKIE_NAME)).toBeUndefined();
    expect((await repo.findUserById(user.id))?.googleLinked).toBe(false);
    expect(await sessionForConfig(token, loadConfig())).toBeTruthy();
    const active = await db.query(
      "SELECT id FROM sessions WHERE user_id=$1 AND revoked_at IS NULL",
      [user.id],
    );
    expect(active.rowCount).toBe(1);
  });

  it("never links two concurrent subjects to the same account", async () => {
    const { user, token } = await existing();
    const subjects = [identity, { ...identity, subject: randomUUID() }];
    const results = await Promise.all(
      subjects.map((candidate) =>
        repo.google.authenticate(
          candidate,
          "fr",
          {
            userId: user.id,
            sessionHash: hashSingleUseToken(token),
          },
          async (account, sessions) => {
            await sessions.issue(
              account.id,
              hashSingleUseToken(random()),
              Math.floor(Date.now() / 1000) + 3600,
            );
          },
        ),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await repo.findUserByEmail(identity.email))?.id).toBe(user.id);
  });

  it("protects the sign-up setting and still permits a returning identity", async () => {
    await finish(await begin());
    await db.query("UPDATE instance_settings SET allow_public_signups=false");
    try {
      expect(destination(await finish(await begin())).pathname).toBe("/fr/app");
      identity = {
        ...identity,
        email: randomUUID() + "@example.test",
        subject: randomUUID(),
      };
      expect(
        destination(await finish(await begin())).searchParams.get("error"),
      ).toBe("signups_disabled");
      expect(await repo.findUserByEmail(identity.email)).toBeNull();
    } finally {
      await db.query("UPDATE instance_settings SET allow_public_signups=true");
    }
  });

  it("does not issue a session after a failed exchange or leak codes in redirects", async () => {
    vi.mocked(oidc.exchangeGoogleCode).mockRejectedValueOnce(
      new Error("error with private-code"),
    );
    const reply = await finish(await begin(), "code=private-code");
    expect(destination(reply).href).toBe(
      origin + "/fr/login?error=google_failed",
    );
    expect(reply.cookies.get(flowCookie)?.maxAge).toBe(0);
    expect(reply.cookies.get(SESSION_COOKIE_NAME)).toBeUndefined();
    expect(await repo.findUserByEmail(identity.email)).toBeNull();
  });

  it("serializes two concurrent recovery attempts for a provisional profile", async () => {
    identity.authoritative = false;
    const token = tokenOf(await finish(await begin()));
    const user = await repo.findUserByEmail(identity.email);
    if (!user) throw new Error("Missing profile");
    const hash = hashSingleUseToken(random()),
      password = hashPassword(random()),
      now = new Date().toISOString();
    await repo.storeAuthToken({
      userId: user.id,
      tokenHash: hash,
      purpose: "reset_password",
      expiresAtIso: new Date(Date.now() + 60_000).toISOString(),
    });
    const updated = await Promise.all(
      Array.from({ length: 4 }, () =>
        repo.resetPasswordWithAuthToken(hash, password, now),
      ),
    );
    expect(updated.filter(Boolean)).toHaveLength(1);
    expect(updated.filter((row) => row === null)).toHaveLength(3);
    expect(await sessionForConfig(token, loadConfig())).toBeNull();
  });

  it("uses a mailbox confirmation once and keeps the confirmed identity after recovery", async () => {
    identity.authoritative = false;
    await finish(await begin());
    const user = await repo.findUserByEmail(identity.email);
    if (!user) throw new Error("Missing profile");
    const tokenHash = hashSingleUseToken(random());
    await repo.storeAuthToken({
      userId: user.id,
      tokenHash,
      purpose: "verify_email",
      expiresAtIso: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(
      await repo.accountMail.apply(tokenHash, "verify_email", randomUUID()),
    ).toBe(false);
    const verified = await Promise.all(
      Array.from({ length: 4 }, () =>
        repo.accountMail.apply(tokenHash, "verify_email", user.id),
      ),
    );
    expect(verified.filter(Boolean)).toHaveLength(1);
    await recover(user.id);
    expect(await repo.findUserById(user.id)).toMatchObject({
      googleLinked: true,
      emailVerified: true,
    });
    expect(destination(await finish(await begin())).pathname).toBe("/fr/app");
  });

  async function watchTogether(owner: string, other: string) {
    const source = randomUUID();
    await db.query(
      "INSERT INTO shared_sources(id,company_name,domain,document_title,category,canonical_url) VALUES($1,'Local','example.test','Terms','tos',$2)",
      [source, origin + "/terms/" + source],
    );
    for (const id of [owner, other])
      await db.query(
        "INSERT INTO user_subscriptions(user_id,shared_source_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')",
        [id, source],
      );
    return source;
  }

  function accountRequest(
    token: string,
    payload: unknown,
    method = "POST",
    site = origin,
  ) {
    const req = new Request(origin + "/api/app/account", {
      method,
      headers: {
        origin: site,
        cookie: SESSION_COOKIE_NAME + "=" + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    return method === "POST" ? requestDeletion(req) : deleteAccount(req);
  }

  async function deletionCode(token: string) {
    const mail = getSharedLocalEmailProvider();
    const before = mail.sent.length;
    const requested = await accountRequest(token, { locale: "fr" });
    expect(requested.status).toBe(200);
    const message = mail.sent[before];
    const code = message?.text.split("\n\n")[1];
    if (!code) throw new Error("Missing deletion confirmation");
    expect(message?.to).toBe(identity.email);
    expect(message?.unsubscribeUrl).toBeUndefined();
    expect(message?.html).not.toContain("href=");
    expect(await requested.text()).not.toContain(code);
    return code;
  }

  it("recovers an imported address, preserves watches and requires explicit email opt-in", async () => {
    const id = randomUUID();
    await db.query(
      "INSERT INTO users(id,email_normalized,email_alerts_enabled) VALUES($1,$2,false)",
      [id, identity.email],
    );
    const other = randomUUID();
    await db.query("INSERT INTO users(id,email_normalized) VALUES($1,$2)", [
      other,
      other + "@example.test",
    ]);
    await watchTogether(id, other);
    const subs = await repo.listUserSubscriptions(id);
    const legacy = signSessionToken(
      {
        role: "user",
        userId: id,
        email: identity.email,
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      secret,
    );
    expect(await sessionForConfig(legacy, loadConfig())).toBeTruthy();
    const mail = getSharedLocalEmailProvider();
    const before = mail.sent.length;
    const forgot = () =>
      forgotPassword(
        post("/api/auth/forgot-password", {
          email: "  " + identity.email.toUpperCase() + "  ",
          locale: "fr",
        }),
      );
    expect(destination(await forgot()).search).toBe("?sent=1");
    await forgot();
    expect(mail.sent).toHaveLength(before + 1);
    expect(mail.sent[before]?.unsubscribeUrl).toBeUndefined();
    const token = mail.sent[before]?.text.match(
      /reset-password\?token=([\w-]+)/,
    )?.[1];
    if (!token) throw new Error("Missing recovery token");
    const password = random();
    const result = await resetPassword(
      post("/api/auth/reset-password", {
        locale: "fr",
        token,
        password,
        confirmPassword: password,
      }),
    );
    expect(destination(result).href).toBe(origin + "/fr/login?reset=1");
    expect(await sessionForConfig(legacy, loadConfig())).toBeNull();
    expect(await repo.findUserById(id)).toMatchObject({
      emailVerified: true,
      emailAlertsEnabled: false,
    });
    expect((await repo.findUserById(id))?.emailVerifiedAt).toBeTruthy();
    const signedIn = await nativeLogin(
      post("/api/auth/request-link", {
        locale: "fr",
        mode: "login",
        email: identity.email,
        password,
      }),
    );
    expect(
      (await sessionForConfig(tokenOf(signedIn), loadConfig()))?.userId,
    ).toBe(id);
    expect(await repo.listUserSubscriptions(id)).toEqual(subs);
    const auth = new PostgresUserAuthStore(repo);
    await auth.updateUserProfile({ userId: id, emailAlertsEnabled: true });
    expect((await repo.findUserById(id))?.emailAlertsEnabled).toBe(true);
  });

  it("allows only one of two distinct recovery links to change a password concurrently", async () => {
    const { user } = await existing();
    const hashes = [hashSingleUseToken(random()), hashSingleUseToken(random())];
    const expiry = new Date(Date.now() + 60_000).toISOString();
    for (const hash of hashes)
      await repo.storeAuthToken({
        userId: user.id,
        purpose: "reset_password",
        tokenHash: hash,
        expiresAtIso: expiry,
      });
    const password = hashPassword(random());
    const now = new Date().toISOString();
    const results = await Promise.all(
      hashes.map((hash) =>
        repo.resetPasswordWithAuthToken(hash, password, now),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    for (const hash of hashes)
      expect(
        await repo.resetPasswordWithAuthToken(hash, password, now),
      ).toBeNull();
    const delayed = new Date(Date.parse(now) - 500).toISOString();
    for (const hash of hashes)
      expect(
        await repo.resetPasswordWithAuthToken(hash, password, delayed),
      ).toBeNull();
  });

  it("keeps exports and shared subscriptions isolated across two complete account deletions", async () => {
    const register = async (country: string, product: string) => {
      identity = {
        ...identity,
        subject: randomUUID(),
        email: randomUUID() + "@example.test",
      };
      const token = tokenOf(await finish(await begin()));
      const user = await repo.findUserByEmail(identity.email);
      if (!user) throw Error("Missing account");
      await repo.readingProfiles.set(user.id, {
        ...(await repo.readingProfiles.get(user.id)),
        country,
      });
      const saved = await repo.footprints.save(user.id, null, [product]);
      if (!saved) throw Error("Missing selection");
      const download = () =>
        exportAccount(
          new Request(origin + "/api/app/account/export", {
            headers: { cookie: SESSION_COOKIE_NAME + "=" + token },
          }),
        );
      return {
        user,
        token,
        identity,
        download,
        country,
        product,
        savedAt: saved.savedAt.toISOString(),
      };
    };
    const a = await register("CM", "youtube.com"),
      b = await register("CA", "whatsapp.com");
    await watchTogether(a.user.id, b.user.id);
    const check = async (current: typeof a, other: typeof a) => {
      const response = await current.download();
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data).toMatchObject({
        profile: { email: current.identity.email },
        preferences: { country: current.country },
      });
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(data.footprint).toEqual({
        products: [current.product],
        savedAt: current.savedAt,
      });
      expect(JSON.stringify(data)).not.toContain(other.product);
      expect(data.subscriptions).toHaveLength(1);
      expect(JSON.stringify(data)).not.toContain(other.identity.email);
    };
    const remove = async (current: typeof a) => {
      identity = current.identity;
      const code = await deletionCode(current.token);
      expect(
        (await accountRequest(current.token, { code, confirm: true }, "DELETE"))
          .ok,
      ).toBe(true);
      expect((await current.download()).status).toBe(401);
      expect(await repo.findUserByEmail(current.identity.email)).toBeFalsy();
      expect((await repo.readingProfiles.get(current.user.id)).country).toBe(
        "",
      );
      expect(await repo.footprints.get(current.user.id)).toBeNull();
      expect(await repo.listUserSubscriptions(current.user.id)).toHaveLength(0);
    };
    await check(a, b);
    await check(b, a);
    await remove(a);
    await check(b, a);
    await remove(b);
  });
  it("deletes only the confirmed Google account, revokes every session and preserves shared evidence", async () => {
    const token = tokenOf(await finish(await begin()));
    const second = tokenOf(await finish(await begin()));
    const user = await repo.findUserByEmail(identity.email);
    if (!user) throw new Error("Missing account");
    const other = randomUUID();
    await db.query(
      "INSERT INTO users(id,email_normalized,email_verified,email_verified_at) VALUES($1,$2,true,NOW())",
      [other, other + "@example.test"],
    );
    const source = await watchTogether(user.id, other);
    const otherWatches = await repo.listUserSubscriptions(other);
    await db.query(
      "INSERT INTO magic_links(email_normalized,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '1 hour')",
      [identity.email, hashSingleUseToken(random())],
    );
    await repo.storeAuthToken({
      userId: user.id,
      purpose: "reset_password",
      tokenHash: hashSingleUseToken(random()),
      expiresAtIso: new Date(Date.now() + 60_000).toISOString(),
    });
    const code = await deletionCode(token);
    const proof = { code, confirm: true };
    expect((await accountRequest(token, { locale: "fr" })).status).toBe(429);
    expect(
      (await accountRequest(token, { ...proof, userId: other }, "DELETE"))
        .status,
    ).toBe(400);
    expect(
      (await accountRequest(token, proof, "DELETE", "https://other.example"))
        .status,
    ).toBe(403);
    expect(
      (await accountRequest(token, { code, confirm: false }, "DELETE")).status,
    ).toBe(400);
    expect((await accountRequest(second, proof, "DELETE")).status).toBe(400);
    expect(await repo.findUserById(user.id)).not.toBeNull();
    const confirmations = await Promise.all([
      accountRequest(token, proof, "DELETE"),
      accountRequest(token, proof, "DELETE"),
    ]);
    expect(confirmations.filter((result) => result.ok)).toHaveLength(1);
    expect(
      confirmations
        .find((result) => result.ok)
        ?.cookies.get(SESSION_COOKIE_NAME)?.maxAge,
    ).toBe(0);
    expect(await sessionForConfig(token, loadConfig())).toBeNull();
    expect(await sessionForConfig(second, loadConfig())).toBeNull();
    expect(await repo.findUserByEmail(identity.email)).toBeNull();
    expect(await repo.listUserSubscriptions(other)).toEqual(otherWatches);
    expect((await repo.monitoringDemand(source)).active).toBe(1);
    expect(await repo.getSharedSource(source)).not.toBeNull();
    const privateRows = await db.query(
      `SELECT 1 FROM sessions WHERE user_id=$1 UNION ALL SELECT 1 FROM auth_tokens WHERE user_id=$1
       UNION ALL SELECT 1 FROM account_deletion_requests WHERE user_id=$1
       UNION ALL SELECT 1 FROM magic_links WHERE email_normalized=$2
       UNION ALL SELECT 1 FROM user_subscriptions WHERE user_id=$1`,
      [user.id, identity.email],
    );
    expect(privateRows.rowCount).toBe(0);
  });

  it("protects a password account against expired codes, guessing and email failures", async () => {
    const { user, token } = await existing();
    const email = getSharedLocalEmailProvider();
    const failing = vi
      .spyOn(email, "send")
      .mockRejectedValueOnce(new Error("unavailable"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect((await accountRequest(token, { locale: "en" })).status).toBe(503);
    expect(warn).toHaveBeenCalledOnce();
    failing.mockRestore();
    const age = () =>
      db.query(
        "UPDATE account_deletion_requests SET created_at=NOW()-INTERVAL '11 minutes',expires_at=NOW()-INTERVAL '1 minute' WHERE user_id=$1",
        [user.id],
      );
    await age();
    const expired = await deletionCode(token);
    await age();
    expect(
      (await accountRequest(token, { code: expired, confirm: true }, "DELETE"))
        .status,
    ).toBe(400);
    const code = await deletionCode(token);
    for (let i = 0; i < 5; i++)
      expect(
        (
          await accountRequest(
            token,
            { code: random().slice(0, 22), confirm: true },
            "DELETE",
          )
        ).status,
      ).toBe(400);
    expect(
      (await accountRequest(token, { code, confirm: true }, "DELETE")).status,
    ).toBe(400);
    expect(await repo.findUserById(user.id)).not.toBeNull();
    await age();
    const valid = await deletionCode(token);
    expect(
      (await accountRequest(token, { code: valid, confirm: true }, "DELETE"))
        .status,
    ).toBe(200);
    expect(await repo.findUserById(user.id)).toBeNull();
  });

  it("rejects administrative, anonymous, demo and legacy deletion requests", async () => {
    const { user, token } = await existing();
    for (const role of ["user", "instance_admin"] as const) {
      const old = signSessionToken(
        {
          role,
          userId: user.id,
          email: identity.email,
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        secret,
      );
      expect((await accountRequest(old, { locale: "fr" })).status).toBe(403);
    }
    expect((await accountRequest("", { locale: "fr" })).status).toBe(401);
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
    expect((await accountRequest(token, { locale: "fr" })).status).toBe(403);
    expect(await repo.findUserById(user.id)).not.toBeNull();
  });
});
