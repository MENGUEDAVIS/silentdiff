import { expect, it } from "vitest";
import {
  researchCandidate,
  regionalPath,
  researchLink,
} from "@/domain/reading-research";

const root = new URL("https://platform.example/");
it("separates the authority and scope checks from document ranking", () => {
  const url = root.href + "business/when-a-transfer-goes-missing";
  expect(researchLink(root, url)).toBeUndefined();
  expect(researchCandidate(root, url)).toMatchObject({ url, kind: "public" });
  expect(researchCandidate(root, root.href + "legal/terms")?.kind).toBe(
    "policy",
  );
  expect(
    researchCandidate(
      root,
      "https://docs.platform.example/manual/sim-card-validity",
    )?.kind,
  ).toBe("support");
});
it.each([
  [
    "https://support-bj.platform.example/fr/articles/4512-virement-bloque",
    "BJ",
  ],
  ["https://faq-tg.platform.example/fr/obtenir-un-avoir", "TG"],
  ["https://platform.example/ng/en/legal/refunds", "NG"],
  ["https://platform.example/fr/ga/achats/retours", "GA"],
  ["https://platform.example/help/%73n/fr/article/9234", "SN"],
  ["https://platform.example/legal/ie/terms", "IE"],
])(
  "keeps a single market across discovery and capture for %s",
  (url, region) => {
    const result = researchCandidate(root, url, region);
    expect(result?.region).toBe(region);
    expect(regionalPath(new URL(url))).toBe(region);
    expect(researchCandidate(root, url)).toEqual(result);
    expect(researchCandidate(root, url, "CM")).toBeUndefined();
  },
);
it("does not treat a translation as a claim of applicability", () => {
  const url =
    "https://help.platform.example/hc/en-us/articles/38954-private-messages";
  expect(researchCandidate(root, url, "SN")?.url).toBe(url);
  expect(regionalPath(new URL(url))).toBeUndefined();
  expect(
    regionalPath(new URL("https://platform.example/de/terms")),
  ).toBeUndefined();
  expect(
    researchCandidate(root, "https://platform.example/ca/terms", "CM"),
  ).toBeUndefined();
  expect(
    researchCandidate(root, root.href + "fr-ci/terms", "CM"),
  ).toBeUndefined();
  expect(
    researchCandidate(root, root.href + "intl/fr_%63a/terms", "CM"),
  ).toBeUndefined();
  expect(regionalPath(new URL(root.href + "fr-ci/terms"))).toBeUndefined();
});
it("rejects contradictory regions even without a supplied country", () => {
  expect(
    researchCandidate(root, "https://support-ug.platform.example/fr/ke/terms"),
  ).toBeUndefined();
  expect(
    researchCandidate(
      new URL(root.href + "rw/en/help"),
      root.href + "ug/en/terms",
    ),
  ).toBeUndefined();
});
it.each([
  "https://shop.platform.example/help",
  "https://support-account.platform.example/rules",
  "https://support-zz.platform.example/fr/aide",
  "https://help-za.tenant.platform.example/terms",
  "https://platform.example.other.example/terms",
  "https://support.platform.example/requests/12345",
  "https://docs.platform.example/private/terms",
  "https://faq.platform.example/login",
  "https://platform.example/u/someone/privacy",
  "https://platform.example/terms?login=1",
  "https://platform.example/help/form/terms",
  "https://platform.example/profile/terms",
  "https://platform.example/help/invite/coupon",
  "https://platform.example/%75sers/abc/terms",
  "https://platform.example/fr/guests/terms;jsessionid=value",
  "https://platform.example/help/%40customer",
  "https://platform.example/help/%ZZ",
  "https://platform.example/private%2Fterms",
  "https://platform.example/help/refund/0123456789abcdef0123456789abcdef0123456789abcdef",
  "https://platform.example/login/terms.pdf",
  "https://platform.example/fr/terms.zip",
  "https://platform.example/payments/report.csv",
  "https://platform.example/appointments/11111111",
])("does not offer private or unrelated resources %s", (url) => {
  expect(researchCandidate(root, url)).toBeUndefined();
});

it.each(["how-to-request-a-refund", "request-a-data-copy"])(
  "allows public request instructions in %s",
  (slug) => {
    const url = new URL("/help/" + slug, root).href;
    expect(researchLink(root, url)).toBe(url);
    expect(researchCandidate(root, url)?.url).toBe(url);
  },
);
it.each(["request", "requests/42", "help/Request/one", "help/%72equests"])(
  "keeps private request segments out of both readers: %s",
  (path) => {
    const url = new URL("/" + path, root).href;
    expect(researchLink(root, url)).toBeUndefined();
    expect(researchCandidate(root, url)).toBeUndefined();
  },
);
