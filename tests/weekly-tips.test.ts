import { describe, it, expect, vi, beforeEach } from "vitest";
import { LocalEmailProvider } from "@/adapters/email";
import { loadConfig } from "@/config";
import { deliverWeeklyTips } from "@/application/weekly-tips";
import { hashSingleUseToken } from "@/application/tokens";
import {
  GET as view,
  POST as unsubscribe,
} from "@/app/api/unsubscribe/tips/route";
import { GET, PATCH } from "@/app/api/app/profile/weekly-tips/route";

const fakes = vi.hoisted(() => ({
  user: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  unsubscribe: vi.fn(),
}));
vi.mock("@/application/request-session", () => ({
  requestSession: fakes.user,
}));
vi.mock("@/db/runtime", () => ({
  getRuntimePostgresRepository: () => ({
    readingProfiles: { weeklyTips: fakes },
  }),
}));
vi.mock("@/config", async (importOriginal) => {
  const cfg = await importOriginal<{ loadConfig: typeof loadConfig }>();
  return {
    ...cfg,
    loadConfig: () => ({
      ...cfg.loadConfig({ NODE_ENV: "test" }),
      demoMode: false,
      appBaseUrl: "https://silentdiff.example",
      emailProvider: "resend",
      resendApiKey: "test",
    }),
  };
});
const config = loadConfig();
function request(body?: unknown, origin = config.appBaseUrl) {
  return new Request(
    config.appBaseUrl + "/api/app/profile/weekly-tips",
    body === undefined
      ? {}
      : {
          method: "PATCH",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify(body),
        },
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  fakes.user.mockResolvedValue({ role: "user", userId: "reader" });
  fakes.get.mockResolvedValue({
    enabled: false,
    language: null,
    consentedAt: null,
  });
});
describe("weekly tips", () => {
  it("uses only the current account and requires an explicit, verified opt-in", async () => {
    const current = await GET(request());
    expect(await current.json()).toMatchObject({ enabled: false });
    expect(current.headers.get("cache-control")).toContain("no-store");
    expect(fakes.get).toHaveBeenCalledWith("reader");
    for (const invalid of [
      { enabled: true },
      { enabled: "true", language: "en" },
      { enabled: true, language: "en", userId: "other" },
      { emailAlertsEnabled: true },
    ])
      expect((await PATCH(request(invalid))).status).toBe(400);
    const data = { enabled: true, language: "fr" };
    expect(
      (await PATCH(request(data, "https://different.example"))).status,
    ).toBe(403);
    fakes.user.mockResolvedValueOnce({ role: "admin" });
    expect((await PATCH(request(data))).status).toBe(401);
    expect(fakes.set).not.toHaveBeenCalled();
    fakes.set.mockResolvedValueOnce(false);
    expect((await PATCH(request(data))).status).toBe(403);
    fakes.set.mockResolvedValue(true);
    fakes.get.mockResolvedValueOnce({ enabled: true, language: "fr" });
    expect(await (await PATCH(request(data))).json()).toMatchObject(data);
    expect(fakes.set).toHaveBeenLastCalledWith("reader", "fr");
    expect(
      await (await PATCH(request({ enabled: false }))).json(),
    ).toMatchObject({ enabled: false });
    expect(fakes.set).toHaveBeenLastCalledWith("reader", null);
  });
  it("sends only claimed tips and never opts out on a GET or an unconfirmed POST", async () => {
    const mail = new LocalEmailProvider();
    const claim = vi.fn(async (id: string) =>
      id === "revoked"
        ? undefined
        : {
            email: id + "@example.org",
            language: id === "alice" ? ("fr" as const) : ("en" as const),
            claimedAt: new Date("2026-12-20T10:00Z"),
          },
    );
    const store = { due: async () => ["revoked", "alice", "bob"], claim };
    expect(await deliverWeeklyTips(store, config, mail)).toEqual({
      sent: 2,
      failed: 0,
    });
    const [fr, en] = mail.sent;
    if (!fr?.unsubscribeUrl || !en?.unsubscribeUrl)
      throw Error("Missing unsubscribe link");
    expect(fr.locale).toBe("fr");
    expect(en.locale).toBe("en");
    expect(fr.html).toContain("Se désabonner des conseils");
    expect(en.text).toContain("Unsubscribe from weekly tips");
    const url = new URL(fr.unsubscribeUrl);
    const token = url.searchParams.get("token");
    if (!token) throw Error("Missing token");
    expect(url.pathname).toBe("/api/unsubscribe/tips");
    expect(fr.unsubscribeUrl).not.toContain("alice");
    expect(fr.unsubscribeUrl).not.toEqual(en.unsubscribeUrl);
    expect(claim).toHaveBeenCalledWith("alice", hashSingleUseToken(token));
    expect(view(new Request(url)).status).toBe(200);
    expect(
      (await unsubscribe(new Request(url, { method: "POST" }))).status,
    ).toBe(400);
    expect(fakes.unsubscribe).not.toHaveBeenCalled();
    const post = () =>
      unsubscribe(
        new Request(url, {
          method: "POST",
          body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }),
        }),
      );
    fakes.unsubscribe.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await post()).status).toBe(200);
    expect(fakes.unsubscribe).toHaveBeenCalledWith(hashSingleUseToken(token));
    expect((await post()).status).toBe(400);
  });
  it("rotates advice by UTC week, never by recipient or history", async () => {
    const mail = new LocalEmailProvider();
    for (const date of ["2026-12-14", "2026-12-20", "2026-12-21"]) {
      await deliverWeeklyTips(
        {
          due: async () => [date],
          claim: async () => ({
            email: date + "@example.org",
            language: "en",
            claimedAt: new Date(date),
          }),
        },
        config,
        mail,
      );
    }
    const texts = mail.sent.map((item) => item.text.split("Unsubscribe")[0]);
    expect(texts[0]).toEqual(texts[1]);
    expect(texts[1]).not.toEqual(texts[2]);
  });
  it("keeps demo and unconfigured workers idle and reports a rejected delivery", async () => {
    const store = {
      due: vi.fn(async () => ["member"]),
      claim: vi.fn(async () => ({
        email: "member@example.org",
        language: "en" as const,
        claimedAt: new Date("2026-12-20"),
      })),
    };
    const mail = new LocalEmailProvider();
    await deliverWeeklyTips(store, { ...config, demoMode: true }, mail);
    await deliverWeeklyTips(store, { ...config, emailProvider: "local" });
    await deliverWeeklyTips(store, { ...config, resendApiKey: undefined });
    expect(store.due).not.toHaveBeenCalled();
    vi.spyOn(mail, "send").mockRejectedValue(new Error("unavailable"));
    expect(await deliverWeeklyTips(store, config, mail)).toEqual({
      sent: 0,
      failed: 1,
    });
    expect(store.claim).toHaveBeenCalledOnce();
  });
});
