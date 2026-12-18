import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";
import { GET } from "@/app/[locale]/manifest.webmanifest/route";

it.each(["fr", "en"])(
  "launches the %s workspace without copying private URLs",
  async (locale) => {
    const response = await GET(
      new Request(
        `https://example.org/${locale}/manifest.webmanifest?private=key`,
      ),
      { params: Promise.resolve({ locale }) },
    );
    expect(response.headers.get("content-type")).toBe(
      "application/manifest+json",
    );
    expect(await response.json()).toMatchObject({
      id: "/",
      scope: "/",
      display: "standalone",
      lang: locale,
      start_url: `/${locale}/app`,
      icons: [192, 512].map((size) => ({
        src: `/silentdiff-${size}.png`,
        sizes: `${size}x${size}`,
        type: "image/png",
      })),
    });
    for (const size of [192, 512]) {
      const png = readFileSync(`public/silentdiff-${size}.png`);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
        size,
        size,
      ]);
    }
  },
);

type WorkerListener = (event: {
  request: { method: string; mode: string; url: string };
  respondWith: (response: Promise<Response>) => void;
}) => void;
function worker() {
  const origin = "https://example.org";
  const listeners = new Map<string, WorkerListener>();
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockRejectedValue(new Error("Offline"));
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      location: { origin },
      addEventListener: (type: string, listener: WorkerListener) =>
        listeners.set(type, listener),
    },
    URL,
    Response,
    fetch,
  });
  function navigate(path: string, method = "GET", mode = "navigate") {
    const listener = listeners.get("fetch");
    if (!listener) throw new Error("Missing fetch listener");
    let result: Promise<Response> | undefined;
    listener({
      request: { url: new URL(path, origin).href, method, mode },
      respondWith: (response) => {
        result = response;
      },
    });
    return result;
  }
  return { navigate, fetch };
}

it("leaves forms, queries, authentication and individual readings to the browser", () => {
  const { navigate, fetch } = worker();
  for (const path of [
    "/fr/app?tab=profile",
    "/en/before-you-agree/lecture?reading=private",
    "/api/auth/google/callback",
    "https://other.example/fr/app",
  ])
    expect(navigate(path)).toBeUndefined();
  expect(navigate("/fr/app", "POST")).toBeUndefined();
  expect(navigate("/fr/app", "GET", "cors")).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
});

it("opens an offline retry screen without storing or replaying workspace responses", async () => {
  const { navigate, fetch } = worker();
  const online = new Response("User profile");
  fetch.mockResolvedValueOnce(online);
  expect(await navigate("/fr/app")).toBe(online);
  expect(fetch).toHaveBeenCalledWith(expect.anything(), { cache: "no-store" });
  const offline = await navigate("/fr/app");
  expect(offline?.status).toBe(503);
  expect(offline?.headers.get("cache-control")).toBe("no-store");
  const html = await offline?.text();
  expect(html).toContain("Réessayer");
  expect(html).not.toContain("User profile");
});
