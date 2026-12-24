import {
  computeDeterministicDiff,
  normalizeDocumentText,
  type DeterministicDiffResult,
} from "@/domain/diff";

export const CAPTURE_QUALITIES = [
  "complete_capture",
  "partial_capture",
  "dynamic_content_unavailable",
  "source_unavailable",
  "access_restricted",
  "content_extraction_failed",
  "historical_evidence_insufficient",
] as const;
export type CaptureQuality = (typeof CAPTURE_QUALITIES)[number];

export type CaptureProvenance =
  | "wayback_raw_html"
  | "wayback_rendered_browser"
  | "live_raw_html"
  | "context_dev_scrape"
  | "live_rendered_browser"
  | "context_dev_browser_actions"
  | "context_dev_monitor";

export interface ExtractionConfigMetadata {
  readonly javascriptRendered: boolean;
  readonly browserActionsUsed: boolean;
  readonly httpStatus: number | null;
  readonly region?: string;
}

export interface DocumentCaptureRecord {
  readonly versionId: string;
  readonly sourceUrl: string;
  readonly capturedAtIso: string;
  readonly provenance: CaptureProvenance;
  readonly extractionConfig: ExtractionConfigMetadata;
  readonly quality: CaptureQuality;
  readonly contentHash: string;
  readonly normalizedText: string;
  readonly diagnostics: readonly string[];
}

export type BaselineTransitionDecision =
  | {
      readonly action: "advance_baseline";
      readonly comparable: true;
      readonly changeClassification: "material_change" | "no_material_change";
      readonly nextBaseline: DocumentCaptureRecord;
      readonly diff: DeterministicDiffResult;
      readonly reason: string;
    }
  | {
      readonly action: "preserve_baseline";
      readonly comparable: false;
      readonly changeClassification:
        "insufficient_evidence" | "incomparable_capture_quality";
      readonly nextBaseline: DocumentCaptureRecord | null;
      readonly diff: null;
      readonly reason: string;
    }
  | {
      readonly action: "initialize_baseline";
      readonly comparable: false;
      readonly changeClassification: "initial_baseline";
      readonly nextBaseline: DocumentCaptureRecord;
      readonly diff: null;
      readonly reason: string;
    };

export interface AssessCaptureInput {
  readonly httpStatus: number | null;
  readonly rawHtml: string;
  readonly extractedText: string;
  readonly provenance: CaptureProvenance;
  readonly expectedMarkers?: readonly string[];
}

const RESTRICTED_PATTERNS = [
  /access denied/i,
  /cf-challenge/i,
  /just a moment\.\.\./i,
  /(?:please |must |need to )enable cookies (?:to continue|to proceed|before (?:you )?(?:continue|proceed))/i,
  /verify you are human/i,
];

const JS_SHELL_PATTERNS = [
  /you need to enable javascript/i,
  /please enable javascript/i,
  /<noscript[^>]*>[\s\S]{0,300}javascript/i,
];

/**
 * Deterministically assesses the capture quality of an observed document snapshot.
 * Never fabricates missing content or assumes a missing section was deleted.
 */
export function assessCaptureQuality(input: AssessCaptureInput): {
  readonly quality: CaptureQuality;
  readonly diagnostics: readonly string[];
} {
  const diagnostics: string[] = [];
  const text = input.extractedText.trim();
  const html = input.rawHtml;

  if (
    input.httpStatus === 401 ||
    input.httpStatus === 403 ||
    input.httpStatus === 429
  ) {
    diagnostics.push(
      `HTTP status ${input.httpStatus} indicates restricted access or rate limiting.`,
    );
    return { quality: "access_restricted", diagnostics };
  }

  if (input.httpStatus !== 200) {
    diagnostics.push(
      `HTTP ${String(input.httpStatus)} did not return a complete document.`,
    );
    return {
      quality:
        input.httpStatus === 206 ? "partial_capture" : "source_unavailable",
      diagnostics,
    };
  }

  // Count line breaks before splitting into a potentially huge array.
  let lines = 1;
  for (let i = 0; i < input.extractedText.length; i++) {
    const c = input.extractedText[i];
    if (c === "\n" || (c === "\r" && input.extractedText[i + 1] !== "\n"))
      lines++;
    if (lines > 50_000) {
      return {
        quality: "partial_capture",
        diagnostics: ["Document exceeds the comparison line limit."],
      };
    }
  }

  // A proxy can return an error template as a successful Markdown response.
  if (
    text.length < 800 &&
    /^(?:#{1,6}\s*)?(?:error:\s*)?(?:this deployment is temporarily paused|(?:50[0234] )?(?:server error|internal server error|bad gateway|service (?:temporarily )?unavailable|gateway time-?out)|404 (?:not found|page not found)|erreur (?:interne )?du serveur)\s*(?:$|[\r\n])/iu.test(
      text,
    )
  ) {
    return {
      quality: "source_unavailable",
      diagnostics: ["Server error page received instead of document."],
    };
  }
  if (text.length < 500 && /enable cookies/i.test(text)) {
    return {
      quality: "access_restricted",
      diagnostics: ["Cookie challenge instead of a document."],
    };
  }
  for (const pat of RESTRICTED_PATTERNS) {
    if (pat.test(text) || pat.test(html)) {
      diagnostics.push(`Access restriction marker matched: ${pat.source}`);
      return { quality: "access_restricted", diagnostics };
    }
  }

  // A login redirect can end in a successful HTTP 200. A password input
  // in a long policy's navigation alone is insufficient to reject the page.
  if (
    text.length < 2_000 &&
    /<input\b[^<>]*\btype\s*=\s*["']?password\b/i.test(html) &&
    /\b(?:sign in|log in|login|connexion|se connecter|vous connecter)\b/i.test(
      text,
    )
  ) {
    diagnostics.push("Login form instead of the public document.");
    return { quality: "access_restricted", diagnostics };
  }

  // Long policies often load a CAPTCHA library in the background. Keep
  // rejecting short screens, visible prompts and actual challenge widgets.
  if (
    /captcha/i.test(text) ||
    (/captcha/i.test(html) &&
      (text.replace(/\s+/gu, " ").length < 1_000 ||
        /security check|security verification|confirm your identity/i.test(
          text,
        ) ||
        /<(?!script\b|meta\b|link\b)[a-z][^<>]*captcha/i.test(html) ||
        /captcha\s*\.\s*(?:render|execute)\s*\(/i.test(html)))
  ) {
    diagnostics.push("Access restriction marker matched: captcha");
    return { quality: "access_restricted", diagnostics };
  }

  const isArchive =
    input.provenance === "wayback_raw_html" ||
    input.provenance === "wayback_rendered_browser";

  const hasJsShell = JS_SHELL_PATTERNS.some((pat) => pat.test(html));

  if (html.trim().length > 0 && text.length === 0) {
    diagnostics.push(
      "Raw HTML received but text extraction produced empty output.",
    );
    return {
      quality: hasJsShell
        ? "dynamic_content_unavailable"
        : "content_extraction_failed",
      diagnostics,
    };
  }

  if (text.length < 80) {
    diagnostics.push(
      `Extracted text is too short (${text.length} chars) for reliable comparison.`,
    );
    if (hasJsShell) {
      return { quality: "dynamic_content_unavailable", diagnostics };
    }
    return {
      quality: isArchive
        ? "historical_evidence_insufficient"
        : "partial_capture",
      diagnostics,
    };
  }

  if (input.expectedMarkers && input.expectedMarkers.length > 0) {
    const lowerText = text.toLowerCase();
    const missing = input.expectedMarkers.filter(
      (m) => !lowerText.includes(m.toLowerCase()),
    );
    if (missing.length === input.expectedMarkers.length) {
      diagnostics.push(
        `None of the expected domain markers (${missing.join(", ")}) were present in extracted text.`,
      );
      if (isArchive) {
        return { quality: "historical_evidence_insufficient", diagnostics };
      }
      return {
        quality: hasJsShell ? "dynamic_content_unavailable" : "partial_capture",
        diagnostics,
      };
    }
    if (missing.length > 0) {
      diagnostics.push(`Partial markers missing: ${missing.join(", ")}.`);
      return { quality: "partial_capture", diagnostics };
    }
  }

  diagnostics.push(
    `Complete capture verified (${text.length} chars, HTTP ${input.httpStatus}).`,
  );
  return { quality: "complete_capture", diagnostics };
}

export function createCaptureRecord(params: {
  readonly versionId: string;
  readonly sourceUrl: string;
  readonly capturedAtIso: string;
  readonly provenance: CaptureProvenance;
  readonly extractionConfig: ExtractionConfigMetadata;
  readonly quality: CaptureQuality;
  readonly normalizedText: string;
  readonly diagnostics: readonly string[];
}): DocumentCaptureRecord {
  return Object.freeze({
    versionId: params.versionId,
    sourceUrl: params.sourceUrl,
    capturedAtIso: params.capturedAtIso,
    provenance: params.provenance,
    extractionConfig: Object.freeze({ ...params.extractionConfig }),
    quality: params.quality,
    contentHash: normalizeDocumentText(params.normalizedText).sha256,
    normalizedText: params.normalizedText,
    diagnostics: Object.freeze([...params.diagnostics]),
  });
}

/**
 * Enforces the SilentDiff baseline integrity invariant:
 * 1. An incomplete capture NEVER silently replaces the last known reliable baseline.
 * 2. Historical and current captures with differing capture qualities are NEVER compared as equivalent.
 * 3. Only two `complete_capture` records can produce a material change classification.
 */
export function evaluateBaselineTransition(
  previousBaseline: DocumentCaptureRecord | null,
  candidate: DocumentCaptureRecord,
): BaselineTransitionDecision {
  if (candidate.quality !== "complete_capture") {
    return {
      action: "preserve_baseline",
      comparable: false,
      changeClassification: "insufficient_evidence",
      nextBaseline: previousBaseline,
      diff: null,
      reason: `Candidate capture quality is "${candidate.quality}". Preserving last reliable baseline without classifying deletion or change.`,
    };
  }

  if (!previousBaseline) {
    return {
      action: "initialize_baseline",
      comparable: false,
      changeClassification: "initial_baseline",
      nextBaseline: candidate,
      diff: null,
      reason: "Initialized reliable baseline from complete capture.",
    };
  }

  if (previousBaseline.quality !== "complete_capture") {
    return {
      action: "preserve_baseline",
      comparable: false,
      changeClassification: "incomparable_capture_quality",
      nextBaseline: previousBaseline,
      diff: null,
      reason: `Previous baseline quality is "${previousBaseline.quality}" while candidate is "${candidate.quality}". Historical and current captures of differing quality cannot be compared as equivalent.`,
    };
  }

  const diff = computeDeterministicDiff(
    previousBaseline.normalizedText,
    candidate.normalizedText,
  );
  const isMaterial =
    diff.hasChanges && (diff.addedCount > 0 || diff.removedCount > 0);

  return {
    action: "advance_baseline",
    comparable: true,
    changeClassification: isMaterial ? "material_change" : "no_material_change",
    nextBaseline: candidate,
    diff,
    reason: isMaterial
      ? `Material change verified between complete captures (+${diff.addedCount}/-${diff.removedCount} lines).`
      : "No material textual change between complete captures.",
  };
}
