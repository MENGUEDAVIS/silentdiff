import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as discover } from "@/app/api/discovery/route";
import { POST as activate } from "@/app/api/app/monitors/route";
import { requestSession } from "@/application/request-session";
import { listUserSubscriptions } from "@/application/runtime-state";
import { authDestination } from "@/application/auth-destination";
import { cataloguePath, catalogueSelection } from "@/domain/discovery";

vi.mock("@/application/request-session", () => ({ requestSession: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

function post(data: unknown) {
  return new Request("https://silentdiff.example/api", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

describe("Catalogue and simulated monitoring", () => {
  it("keeps specific document IDs through login without accepting arbitrary redirect parameters", () => {
    const path = cataloguePath(
      "fr",
      "google.com",
      ["tos", "tos"],
      ["google-drive", "second-id"],
    );
    expect(authDestination(path, "fr")).toEqual(path);
    expect(
      catalogueSelection(
        new URL(path, "https://example.org").searchParams.get("selected"),
      ),
    ).toEqual(["google-drive", "second-id"]);
    for (const invalid of [
      "a,b,c,d",
      "a,https://example.com",
      "../",
      "id?next=admin",
      "a".repeat(129),
    ]) {
      expect(catalogueSelection(invalid)).toEqual([]);
    }
  });
  it("resolves known companies without an account or a provider call and keeps all three pages on login", async () => {
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
    vi.mocked(requestSession).mockResolvedValue(null);
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network call"));
    const categories = ["tos", "privacy", "pricing"] as const;
    const response = await discover(
      post({
        mode: "domain",
        domain: "Stripe",
        categories: categories.slice(0, 2),
      }),
    );
    expect(await response.json()).toMatchObject({
      domain: "stripe.com",
      candidates: [{ id: "stripe-tos" }, { id: "stripe-privacy" }],
    });
    const path = cataloguePath("fr", "stripe.com", categories);
    expect(authDestination(path, "fr")).toEqual(path);
    expect(
      (
        await discover(
          post({
            mode: "domain",
            domain: "unknown.example",
            categories: ["api"],
          }),
        )
      ).status,
    ).toBe(401);
    expect(network).not.toHaveBeenCalled();
  });
  it("stores only selected catalogue entries in demo and labels supplied links without fetching them", async () => {
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
    vi.mocked(requestSession).mockResolvedValue({
      userId: "usr_local_1",
      role: "user",
      email: "user@example.org",
      exp: 9999999999,
    });
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network call"));
    const direct = await discover(
      post({ mode: "direct", url: "https://example.org/pricing" }),
    );
    expect(await direct.json()).toMatchObject({
      simulated: true,
      candidates: [
        {
          officialUrl: "https://example.org/pricing",
          verifiedBy: "user_supplied",
        },
      ],
    });
    expect(
      (
        await discover(
          post({ mode: "direct", url: "https://localhost/pricing" }),
        )
      ).status,
    ).toBe(400);
    expect(
      (await activate(post({ documentIds: ["stripe-pricing", "unknown"] })))
        .status,
    ).toBe(404);
    expect(listUserSubscriptions("usr_local_1")).toHaveLength(0);
    const activated = await activate(post({ documentIds: ["stripe-tos"] }));
    expect(activated.status).toBe(201);
    expect(await activated.json()).toMatchObject({
      simulated: true,
      failed: [],
      activated: [{ sourceUrl: "https://stripe.com/legal/ssa" }],
    });
    expect(listUserSubscriptions("usr_local_1")).toHaveLength(1);
    expect(network).not.toHaveBeenCalled();
  });
});
