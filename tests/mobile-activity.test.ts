import { beforeEach, expect, it, vi } from "vitest";
import { RepositoryError } from "@/db/repository";
import { GET, POST } from "@/app/api/app/activity/route";
import { computeDeterministicDiff } from "@/domain/diff";
const origin = "https://mobile.example.invalid",
  url = origin + "/api/app/activity",
  sourceUrl = origin + "/policy",
  id = "426a59aa-32b0-4df2-9e6f-feaf93516863";
const config = {
  demoMode: false,
  appBaseUrl: origin,
  contextDevApiKey: "synthetic-only",
};
let owner: string | null = "A";
const source = {
  canonicalUrl: sourceUrl,
  status: "active",
  lastBaselineQuality: "complete_capture",
  lastBaselineHash: "synthetic",
  lastBaselineText: "old",
  companyName: "Sample",
  documentTitle: "Rules",
  domain: "mobile.example.invalid",
  category: "privacy",
};
const binding = {
  sourceId: "source",
  monitorId: "running",
  watchToken: "synthetic",
  encryptedWebhookSecret: "synthetic",
  state: "active",
};
const repo = {
  assertVerifiedUser: vi.fn(),
  assertUserCapacity: vi.fn(),
  assertContextMonitorCapacity: vi.fn(),
  withContextMonitorLocks: async (
    urls: string[],
    run: (store: unknown) => Promise<Response>,
  ) => run(repo),
  getContextMonitorBinding: async () => binding,
  getSharedSource: async () => source,
  listUserSubscriptions: async () => [],
  subscribeUserToSource: vi.fn(async () => ({ subscription: { id: "sub" } })),
  getInstanceSettings: vi.fn(async () => ({ killSwitchActive: false })),
  changes: {
    listForUser: vi.fn(async () => []),
    findForUser: vi.fn(async (user: string, event: string) =>
      user === "A" && event === id
        ? {
            id,
            sourceUrl,
            detectedAt: "2026-12-10",
            oldDate: "2026-12-03",
            areas: ["CM"],
            diff: computeDeterministicDiff(
              "Private heading\n7 days",
              "Private heading\n14 days",
            ),
          }
        : null,
    ),
  },
};
vi.mock("@/config", () => ({ loadConfig: () => config }));
vi.mock("@/application/request-session", () => ({
  requestSession: async () => (owner ? { userId: owner, role: "user" } : null),
}));
vi.mock("@/db/runtime", () => ({ getRuntimePostgresRepository: () => repo }));
vi.mock("@/application/footprint", () => ({
  footprintCatalogue: () => [{ id: "test", documents: [{ url: sourceUrl }] }],
}));
const headers = { origin, "content-type": "application/json" };
const selection = { serviceId: "test", sourceUrl, confirmed: true };
const post = (body: unknown) =>
  POST(
    new Request(url, { method: "POST", headers, body: JSON.stringify(body) }),
  );
beforeEach(() => {
  owner = "A";
  config.demoMode = false;
  binding.state = "active";
  vi.clearAllMocks();
});
it("rejects signed-out users, demo mode, other origins and undeclared fields", async () => {
  owner = null;
  expect((await post(selection)).status).toBe(401);
  owner = "A";
  config.demoMode = true;
  expect((await post(selection)).status).toBe(403);
  config.demoMode = false;
  expect((await GET(new Request(url))).status).toBe(403);
  expect((await post({ ...selection, history: [] })).status).toBe(400);
  expect(
    (await post({ ...selection, sourceUrl: origin + "/other" })).status,
  ).toBe(400);
  expect(repo.subscribeUserToSource).not.toHaveBeenCalled();
});
it("can only join an existing active source for the verified user", async () => {
  binding.state = "paused";
  expect((await post(selection)).status).toBe(409);
  expect(repo.subscribeUserToSource).not.toHaveBeenCalled();
  binding.state = "active";
  expect((await post(selection)).status).toBe(200);
  expect(repo.assertVerifiedUser).toHaveBeenCalledWith("A");
  expect(repo.assertUserCapacity).toHaveBeenCalledWith("A", [sourceUrl]);
  expect(repo.assertContextMonitorCapacity).toHaveBeenCalledWith(0);
  expect(repo.subscribeUserToSource).toHaveBeenCalledWith(
    expect.objectContaining({ userId: "A", sourceUrl }),
  );
});
it("restricts excerpts to recorded recipients and omits unchanged context", async () => {
  const read = () => GET(new Request(url + "?id=" + id, { headers }));
  const response = await read();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({
    id,
    sourceUrl,
    detectedAt: "2026-12-10",
    oldDate: "2026-12-03",
    areas: ["CM"],
    before: ["7 days"],
    after: ["14 days"],
  });
  owner = "B";
  expect((await read()).status).toBe(404);
  await GET(new Request(url + "?lang=en", { headers }));
  expect(repo.changes.listForUser).toHaveBeenCalledWith("B", "en");
});

it("fails closed on disabled monitoring, unknown capacity, missing verification and quota failure", async () => {
  repo.getInstanceSettings.mockResolvedValueOnce({ killSwitchActive: true });
  expect((await post(selection)).status).toBe(409);
  repo.assertVerifiedUser.mockRejectedValueOnce(
    new RepositoryError("EMAIL_VERIFICATION_REQUIRED", "test"),
  );
  expect((await post(selection)).status).toBe(403);
  repo.assertUserCapacity.mockRejectedValueOnce(
    new RepositoryError("SUBSCRIPTION_LIMIT", "test"),
  );
  expect((await post(selection)).status).toBe(409);
  repo.assertContextMonitorCapacity.mockRejectedValueOnce(
    new RepositoryError("BUDGET_EXCEEDED", "test"),
  );
  expect((await post(selection)).status).toBe(409);
  repo.assertContextMonitorCapacity.mockRejectedValueOnce(new Error("offline"));
  expect((await post(selection)).status).toBe(503);
  expect(repo.subscribeUserToSource).not.toHaveBeenCalled();
});
