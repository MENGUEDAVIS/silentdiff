import { afterEach, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/request-link/route";
import { GET, PATCH } from "@/app/api/app/profile/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { SESSION_COOKIE_NAME } from "@/application/auth";
vi.mock("@/application/account-mail", () => ({
  requestAccountMail: async () => "queued",
}));
afterEach(() => {
  vi.unstubAllEnvs();
});
it("supports a form session, private profile and sign out from a mobile client", async () => {
  const origin = "https://mobile.example.invalid";
  vi.stubEnv("APP_BASE_URL", origin);
  vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
  vi.stubEnv("SESSION_SECRET", "synthetic-mobile-session-test-only-000000");
  const email = "mobile-account@example.invalid";
  const form = (mode: string) =>
    login(
      new Request(origin + "/api/auth/request-link", {
        method: "POST",
        headers: { origin },
        body: new URLSearchParams({
          mode,
          email,
          password: "synthetic test + &",
          displayName: "Test",
          locale: "fr",
        }),
      }),
    );
  const registered = await form("register");
  expect(registered.status).toBe(303);
  expect(registered.headers.get("location")).toContain("verification=queued");
  const response = await form("login");
  const session = response.cookies.get(SESSION_COOKIE_NAME);
  expect(session?.secure).toBe(true);
  expect(session?.httpOnly).toBe(true);
  expect(session?.maxAge).toBe(43200);
  const headers = {
    origin,
    cookie: SESSION_COOKIE_NAME + "=" + session?.value,
    "content-type": "application/json",
  };
  const url = origin + "/api/app/profile";
  const fetched = await GET(new Request(url, { headers }));
  expect(fetched.status).toBe(200);
  expect(await fetched.json()).toMatchObject({
    profile: { email, displayName: "Test", alertLanguage: "fr" },
  });
  const edit = {
    displayName: "Updated",
    alertLanguage: "en",
    emailAlertsEnabled: false,
  };
  const saved = await PATCH(
    new Request(url, { method: "PATCH", headers, body: JSON.stringify(edit) }),
  );
  expect(await saved.json()).toMatchObject({ profile: edit });
  const out = await logout(
    new Request(origin + "/api/auth/logout", { method: "POST", headers }),
  );
  expect(out.status).toBe(303);
  expect(out.cookies.get(SESSION_COOKIE_NAME)?.value).toBe("");
});
