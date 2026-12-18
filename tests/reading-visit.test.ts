import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/before-you-agree/visit/route";
import { trackVisibleReading } from "@/components/ReadingVisit";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("records visible visits only once per tab until 30 minutes of inactivity", () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { visibilityState: "hidden" });
  const values = new Map<string, string>();
  const fetchVisit = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  });
  vi.stubGlobal("fetch", fetchVisit);
  const stop = trackVisibleReading();
  expect(fetchVisit).not.toHaveBeenCalled();
  doc.visibilityState = "visible";
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(fetchVisit).toHaveBeenCalledTimes(1);
  stop();
  vi.advanceTimersByTime(20 * 60 * 1000);
  const unmount = trackVisibleReading();
  vi.advanceTimersByTime(20 * 60 * 1000);
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(fetchVisit).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(30 * 60 * 1000);
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(fetchVisit).toHaveBeenCalledTimes(2);
  unmount();
  vi.advanceTimersByTime(30 * 60 * 1000);
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(fetchVisit).toHaveBeenCalledTimes(2);
});

it("requires the visit signal and same origin even in demo mode", async () => {
  const origin = "https://silentdiff.example";
  vi.stubEnv("APP_BASE_URL", origin);
  vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
  vi.stubEnv("ENABLE_BEFORE_YOU_AGREE", "true");
  vi.stubEnv(
    "SESSION_SECRET",
    "local-test-session-for-reading-an-example-only",
  );
  const post = (from: string, signal: string) =>
    POST(
      new Request(origin + "/api/before-you-agree/visit", {
        method: "POST",
        headers: { origin: from, "x-reading-visit": signal },
      }),
    );
  expect((await post(origin, "visible")).status).toBe(204);
  expect((await post("https://other.example", "visible")).status).toBe(403);
  expect((await post(origin, "")).status).toBe(403);
  vi.stubEnv("ENABLE_BEFORE_YOU_AGREE", "false");
  expect((await post(origin, "visible")).status).toBe(404);
});
