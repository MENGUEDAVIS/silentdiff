import { it, expect, vi } from "vitest";
import { resolveService } from "@/application/service-resolution";
const approve = async () => JSON.stringify({ id: 0, verified: true });
const signal = [
  { url: "https://signal.org/", title: "Signal Messenger: Speak Freely" },
  { url: "https://signal.org/download/", title: "Signal >> Download" },
  { url: "https://signalli.com/", title: "Signalli" },
];
it("accepts an enriched brand title only with corroborating paths and a valid verdict", async () => {
  expect((await resolveService("Signal", signal, approve)).url).toBe(
    "https://signal.org/",
  );
  expect(
    (await resolveService("Signal", [signal[0]!, signal[0]!], approve)).url,
  ).toBeUndefined();
  for (const result of [
    null,
    "bad JSON",
    '{"id":42,"verified":true}',
    '{"id":0,"verified":true,"url":"https://example.org"}',
    '{"id":0,"verified":false}',
  ]) {
    expect(await resolveService("Signal", signal, async () => result)).toEqual({
      choices: [{ name: "Signal", domain: "signal.org" }],
    });
  }
});
it("asks which publisher is meant regardless of model confidence", async () => {
  const plan = vi.fn(async () => JSON.stringify({ id: 1, verified: true }));
  const answer = await resolveService(
    "Mercury",
    [
      { url: "https://mercury.com/", title: "Online Business Banking" },
      { url: "https://mercury.co.nz/", title: "Mercury | Electricity" },
      { url: "https://mercury.co.nz/about", title: "Mercury" },
    ],
    plan,
  );
  expect(plan).toHaveBeenCalledOnce();
  expect(answer).toEqual({
    choices: [
      { name: "Mercury", domain: "mercury.co.nz" },
      { name: "Mercury", domain: "mercury.com" },
    ],
  });
});
it("never gives the planner arbitrary URLs or sends a lone alias to the reader", async () => {
  const plan = vi.fn(approve);
  expect(
    await resolveService(
      "Square",
      [
        { url: "https://squareup.com/us/en", title: "Square Payments" },
        { url: "https://squareup.com/us/en/about", title: "About Square" },
        { url: "https://square.com.eg/", title: "Square" },
        { url: "https://square.com/?secret=private", title: "Square" },
        { url: "https://other.example/", title: "Square" },
      ],
      plan,
    ),
  ).toEqual({
    choices: [
      { name: "Square", domain: "squareup.com" },
      { name: "Square", domain: "square.com.eg" },
    ],
  });
  expect(JSON.stringify(plan.mock.calls)).not.toMatch(
    /private|secret|other.example|us\/en/,
  );
});

it.each([
  ["Airtel Niger", "airtel.ne", "Airtel Prepaid"],
  ["Yas Togo", "yas.tg", "Yas Togo"],
  ["Mistral AI", "mistral.ai", "Mistral Models"],
])(
  "matches the service’s country suffix or its full domain in %s",
  async (name, domain, title) => {
    const url = "https://" + domain + "/";
    const results = [
      { url, title },
      { url: url + "about", title },
      { url: "https://airtel.com.ng/", title: "Airtel" },
    ];
    expect((await resolveService(name, results, approve)).url).toBe(url);
  },
);
it("asks for confirmation when the name is a specific product of a larger service", async () => {
  expect(
    await resolveService(
      "GitHub Copilot",
      ["copilot", "features/copilot"].map((path) => ({
        url: "https://github.com/" + path,
        title: "GitHub Copilot",
      })),
      approve,
    ),
  ).toEqual({ choices: [{ name: "GitHub Copilot", domain: "github.com" }] });
});
