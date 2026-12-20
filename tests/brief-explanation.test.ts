import { it, expect, vi } from "vitest";
import { explainBrief } from "@/application/brief-explanation";
import { personalBrief, briefVersion } from "@/application/personal-brief";
import { buildCompanyBrief } from "@/application/company-brief";
import { POST } from "@/app/api/app/company-brief/route";
import { loadConfig } from "@/config";

const make = (text: string, country = "CM") =>
  buildCompanyBrief(
    [
      {
        title: "Privacy",
        url: "https://example.org/privacy",
        text,
        observedAt: "2026-12-01T00:00:00Z",
      },
    ],
    country,
    "en",
  );
const clause =
  "We keep your personal data for 30 days after you close your account.";
it("ties explanations to the account's country and document version", async () => {
  const brief = make(clause);
  expect(briefVersion(brief)).not.toEqual(briefVersion(make(clause, "CA")));
  expect(briefVersion(brief)).not.toEqual(
    briefVersion(make(clause.replace("30", "90"))),
  );
  const companyPages = vi.fn();
  expect(
    await personalBrief("example.org", [], { companyPages }, "CA", "fr"),
  ).toBeUndefined();
  expect(companyPages).not.toHaveBeenCalled();
});
it("only sends public passages, accepts a supported claim once, and rejects changed terms", async () => {
  const brief = make(clause);
  const id = brief.topics[0]?.id;
  const summary = clause.replace("We keep", "The service keeps");
  expect(id).toBeTruthy();
  const call = vi.fn(async () =>
    JSON.stringify([
      { id, text: summary },
      { id: "unknown", text: clause },
    ]),
  );
  expect(await explainBrief(brief, "en", call)).toEqual([
    { id, text: summary },
  ]);
  expect(JSON.stringify(call.mock.calls)).not.toContain("CM");
  expect(JSON.stringify(call.mock.calls)).not.toContain("example.org");
  for (const text of [
    clause,
    summary.replace("30", "90"),
    summary.replace("keeps", "does not keep"),
    summary + " In Canada.",
    summary + " https://example.org",
  ]) {
    expect(
      await explainBrief(brief, "en", async () =>
        JSON.stringify([{ id, text }]),
      ),
    ).toEqual([]);
  }
});
it("does not submit contact details or a private prompt", async () => {
  const call = vi.fn();
  await explainBrief(
    make(
      "You can export your personal data by writing to privacy@example.org.",
    ),
    "fr",
    call,
  );
  expect(call).not.toHaveBeenCalled();
});
it("requires both an authenticated account and same-origin JSON", async () => {
  const origin = loadConfig().appBaseUrl;
  const request = (from: string) =>
    new Request(origin + "/api/app/company-brief", {
      method: "POST",
      headers: { origin: from, "Content-Type": "application/json" },
      body: "{}",
    });
  expect((await POST(request("https://other.example"))).status).toBe(403);
  expect((await POST(request(origin))).status).toBe(401);
});
