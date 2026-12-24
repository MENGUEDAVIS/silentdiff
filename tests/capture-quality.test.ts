import { describe, expect, it } from "vitest";
import {
  assessCaptureQuality,
  createCaptureRecord,
  evaluateBaselineTransition,
} from "@/domain/capture-quality";

describe("Capture quality model & baseline integrity guard", () => {
  const reliableBaseline = createCaptureRecord({
    versionId: "v1",
    sourceUrl: "https://example.com/pricing",
    capturedAtIso: "2026-11-01T00:00:00Z",
    provenance: "context_dev_scrape",
    extractionConfig: {
      javascriptRendered: true,
      browserActionsUsed: false,
      httpStatus: 200,
    },
    quality: "complete_capture",
    normalizedText:
      "Starter Plan: $10/seat/month.\nPro Plan: $25/seat/month.\nEnterprise: Custom.",
    diagnostics: ["Complete capture verified."],
  });

  it("distinguishes a cookie policy from a cookie challenge", () => {
    const assess = (text: string) =>
      assessCaptureQuality({
        extractedText: text,
        rawHtml: `<article>${text}</article>`,
        httpStatus: 200,
        provenance: "live_raw_html",
      }).quality;
    expect(assess("Please enable cookies to continue")).toBe(
      "access_restricted",
    );
    expect(
      assess(
        "You can enable cookies in your browser settings. You may also delete previously saved cookies at any time. ".repeat(
          10,
        ),
      ),
    ).toBe("complete_capture");
  });

  it("distinguishes a login screen returning HTTP 200 from a policy with a sign-in menu", () => {
    const page = {
      rawHtml:
        '<form><input type=email><input type="password"><button>Se connecter</button></form>',
      extractedText:
        "Connexion requise. Pour consulter ce document, veuillez vous connecter à votre compte. Courriel Mot de passe Se connecter",
      httpStatus: 200,
      provenance: "live_raw_html" as const,
    };
    expect(assessCaptureQuality(page).quality).toBe("access_restricted");
    expect(
      assessCaptureQuality({
        ...page,
        extractedText:
          page.extractedText + reliableBaseline.normalizedText.repeat(32),
      }).quality,
    ).toBe("complete_capture");
  });

  it("rejects an excessive number of lines before a baseline can be created", () => {
    expect(
      assessCaptureQuality({
        rawHtml: "",
        extractedText: "price\r\n".repeat(50_000),
        httpStatus: 200,
        provenance: "live_raw_html",
      }).quality,
    ).toBe("partial_capture");
  });

  it("accepts a full policy with a dormant CAPTCHA library but rejects verification screens", () => {
    const policy =
      "Our terms describe the rights and obligations of each party. ".repeat(
        50,
      );
    const library =
      '<script>window.settings = {"captchaEnabled":true}</script>';
    function assess(markup: string, text: string) {
      return assessCaptureQuality({
        rawHtml: markup + "<main>" + text + "</main>",
        extractedText: text,
        httpStatus: 200,
        provenance: "live_raw_html",
      }).quality;
    }
    expect(assess(library, policy)).toBe("complete_capture");
    const settings =
      '<script>window.vendors = ["arkose_captcha","google_recaptcha"]</script>';
    expect(assess(settings, policy.slice(0, 1450))).toBe("complete_capture");
    expect(
      assess(settings, "Please wait." + " ".repeat(3000) + "Continue"),
    ).toBe("access_restricted");
    expect(assess(library, "Continue to view the document. ".repeat(5))).toBe(
      "access_restricted",
    );
    expect(assess(library, "Complete the CAPTCHA to continue. " + policy)).toBe(
      "access_restricted",
    );
    for (const screen of [
      '<form id="captcha-form"></form>',
      '<div class="g-recaptcha"></div>',
      '<script src="/cf-challenge"></script>',
      '<img src="/captcha.png">',
      '<body class="captcha-page">',
      '<script>grecaptcha.render("check")</script>',
      "<script>hcaptcha.execute()</script>",
    ]) {
      expect(assess(screen, policy)).toBe("access_restricted");
    }
  });

  it.each([204, 206, 301, 304, 400, 408, 451, 502])(
    "never accepts a long error or incomplete body with status %i",
    (httpStatus) => {
      const extractedText = "Service temporarily unavailable. ".repeat(10);
      expect(
        assessCaptureQuality({
          httpStatus,
          extractedText,
          rawHtml: extractedText,
          provenance: "live_raw_html",
        }).quality,
      ).not.toBe("complete_capture");
    },
  );

  it("classifies source unavailable, access restricted, dynamic unavailable, and historical insufficient accurately", () => {
    expect(
      assessCaptureQuality({
        httpStatus: 503,
        rawHtml: "",
        extractedText: "",
        provenance: "live_raw_html",
      }).quality,
    ).toBe("source_unavailable");

    expect(
      assessCaptureQuality({
        httpStatus: 403,
        rawHtml: "<html>Access Denied</html>",
        extractedText: "Access Denied",
        provenance: "live_raw_html",
      }).quality,
    ).toBe("access_restricted");

    expect(
      assessCaptureQuality({
        httpStatus: 200,
        rawHtml:
          "<html><noscript>Please enable JavaScript to view this page</noscript></html>",
        extractedText: "Please enable JavaScript",
        provenance: "live_raw_html",
      }).quality,
    ).toBe("dynamic_content_unavailable");

    expect(
      assessCaptureQuality({
        httpStatus: 200,
        rawHtml:
          "<html><body><div>Header Footer Legal Privacy Terms Company About Contact Blog</div></body></html>",
        extractedText:
          "Header Footer Legal Privacy Terms Company About Contact Blog Navigation Menu Only Without Any Pricing Table",
        provenance: "wayback_raw_html",
        expectedMarkers: ["$", "/month"],
      }).quality,
    ).toBe("historical_evidence_insufficient");

    expect(
      assessCaptureQuality({
        httpStatus: 200,
        rawHtml: "<html><body><div>Only markup</div></body></html>",
        extractedText: "",
        provenance: "live_raw_html",
      }).quality,
    ).toBe("content_extraction_failed");
  });

  it("NEVER silently replaces a reliable baseline with an incomplete or failed capture", () => {
    const partialCandidate = createCaptureRecord({
      versionId: "v2-broken",
      sourceUrl: "https://example.com/pricing",
      capturedAtIso: "2026-12-01T00:00:00Z",
      provenance: "live_raw_html",
      extractionConfig: {
        javascriptRendered: false,
        browserActionsUsed: false,
        httpStatus: 200,
      },
      quality: "dynamic_content_unavailable",
      normalizedText: "Loading pricing...",
      diagnostics: ["JS shell only."],
    });

    const decision = evaluateBaselineTransition(
      reliableBaseline,
      partialCandidate,
    );
    expect(decision.action).toBe("preserve_baseline");
    expect(decision.comparable).toBe(false);
    expect(decision.changeClassification).toBe("insufficient_evidence");
    expect(decision.nextBaseline?.versionId).toBe("v1");
    expect(decision.diff).toBeNull();
  });

  it("refuses to compare an insufficient historical capture against a complete current capture", () => {
    const insufficientArchive = createCaptureRecord({
      versionId: "arch-2025",
      sourceUrl: "https://example.com/pricing",
      capturedAtIso: "2025-03-01T00:00:00Z",
      provenance: "wayback_raw_html",
      extractionConfig: {
        javascriptRendered: false,
        browserActionsUsed: false,
        httpStatus: 200,
      },
      quality: "historical_evidence_insufficient",
      normalizedText: "Navigation shell without rendered pricing tiers.",
      diagnostics: ["Pricing markers missing in archived capture."],
    });

    const decision = evaluateBaselineTransition(
      insufficientArchive,
      reliableBaseline,
    );
    expect(decision.action).toBe("preserve_baseline");
    expect(decision.comparable).toBe(false);
    expect(decision.changeClassification).toBe("incomparable_capture_quality");
    expect(decision.diff).toBeNull();
  });

  it("classifies material changes and advances baseline only when both captures are complete", () => {
    const updatedComplete = createCaptureRecord({
      versionId: "v2",
      sourceUrl: "https://example.com/pricing",
      capturedAtIso: "2026-12-06T00:00:00Z",
      provenance: "context_dev_scrape",
      extractionConfig: {
        javascriptRendered: true,
        browserActionsUsed: false,
        httpStatus: 200,
      },
      quality: "complete_capture",
      normalizedText:
        "Starter Plan: $19/seat/month.\nPro Plan: $25/seat/month.\nEnterprise: Custom.",
      diagnostics: ["Complete capture verified."],
    });

    const decision = evaluateBaselineTransition(
      reliableBaseline,
      updatedComplete,
    );
    expect(decision.action).toBe("advance_baseline");
    if (decision.action !== "advance_baseline")
      throw new Error("Expected advance_baseline");
    expect(decision.comparable).toBe(true);
    expect(decision.changeClassification).toBe("material_change");
    expect(decision.nextBaseline.versionId).toBe("v2");
    expect(decision.diff.addedCount).toBeGreaterThan(0);
    expect(decision.diff.removedCount).toBeGreaterThan(0);
  });
});

it.each([
  "404 Not Found\nUnavailable",
  "503 Service Temporarily Unavailable",
  "504 Gateway Time-out",
  "# Error: Server Error\nThe server encountered a temporary error.",
  "502 Bad Gateway\nPlease try again later.",
])("excludes a server error delivered as HTTP 200: %s", (extractedText) => {
  expect(
    assessCaptureQuality({
      extractedText,
      httpStatus: 200,
      rawHtml: "",
      provenance: "context_dev_scrape",
    }).quality,
  ).toBe("source_unavailable");
});
