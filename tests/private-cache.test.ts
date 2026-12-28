import { expect, it } from "vitest";
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import nextConfig from "../next.config.mjs";

async function headersFor(path: string) {
  const response = await unstable_getResponseFromNextConfig({
    url: "https://silentdiff.example" + path,
    nextConfig,
  });
  return response.headers;
}

it.each([
  "/fr/app",
  "/en/app/changes/123",
  "/fr/admin",
  "/en/admin/login",
  "/fr/footprint",
  "/en/before-you-agree/lecture",
  "/api/app/profile",
  "/api/admin/settings",
  "/api/auth/google/callback",
])("marks %s private at the Next.js routing layer", async (path) => {
  const headers = await headersFor(path);
  expect(headers.get("cache-control")).toBe("private, no-store");
  expect(headers.get("x-frame-options")).toBe("DENY");
});

it("keeps the public logo cacheable and revalidates the service worker", async () => {
  expect((await headersFor("/logo.png")).get("cache-control")).toBeNull();
  expect((await headersFor("/sw.js")).get("cache-control")).toBe(
    "no-cache, must-revalidate",
  );
});
