import { changeAreas, classifyChangeAreas } from "@/domain/change-territory";
import { issueToken } from "@/application/tokens";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  ByokChangeExplainer,
  buildDeterministicFallback,
  hasChangeEvidence,
  type ChangeExplainer,
  type AiUsageRecorder,
  type VerifiedChangeExplanation,
} from "@/adapters/ai-explainer";
import {
  IdempotentEmailDispatcher,
  LocalEmailProvider,
  hashRecipientForLog,
  renderChangeAlertEmail,
  type EmailProvider,
} from "@/adapters/email";
import type { AppConfig } from "@/config";
import {
  assessCaptureQuality,
  createCaptureRecord,
  evaluateBaselineTransition,
  type CaptureProvenance,
  type CaptureQuality,
  type DocumentCaptureRecord,
  type ExtractionConfigMetadata,
} from "@/domain/capture-quality";
import {
  normalizeDocumentText,
  type DeterministicDiffResult,
} from "@/domain/diff";
import {
  isEligibleForNotification,
  type SubscriptionStatus,
} from "@/domain/subscription";
import { UnsafeUrlError, validateAndNormalizePublicUrl } from "@/domain/url";
import { readWebhookBody } from "@/application/webhook-body";
import { verifyContextWebhookSignature } from "@/domain/webhook";
import type { Locale } from "@/i18n/messages";

export interface PipelineSourceDescriptor {
  readonly sourceId: string;
  readonly companyName: string;
  readonly documentTitle: string;
  readonly sourceUrl: string;
  readonly expectedMarkers?: readonly string[];
}

export interface PipelineSubscriber {
  readonly subscriptionId: string;
  readonly userId: string;
  readonly email: string;
  readonly alertLanguage: Locale;
  readonly country?: string;
  readonly emailAlertsEnabled: boolean;
  readonly status: SubscriptionStatus | "paused";
  readonly expiresAtUtc: Date | null;
}

export interface BaselineStore {
  getBaseline(sourceId: string): Promise<DocumentCaptureRecord | null>;
  saveBaseline(
    sourceId: string,
    record: DocumentCaptureRecord,
    change?: {
      previous: DocumentCaptureRecord;
      diff: DeterministicDiffResult;
    },
  ): Promise<void>;
  markLastChecked(sourceId: string, checkedAtIso: string): Promise<void>;
}

export interface SubscriberDirectory {
  listSubscribersForSource(
    sourceId: string,
  ): Promise<readonly PipelineSubscriber[]>;
  isSubscriberStillEligible?(subscriptionId: string, nowUtc: Date): boolean;
}

export interface EmailDeliveryItem {
  readonly subscriptionId: string;
  readonly locale: Locale;
  readonly dispatched: boolean;
  readonly skippedReason?:
    | "alerts_disabled"
    | "outside_territory"
    | "ineligible_subscription"
    | "deduplicated"
    | "send_failed";
  readonly providerMessageId?: string;
  readonly recipientHash: string;
}

export interface EmailDeliveryReport {
  readonly attempted: number;
  readonly sent: number;
  readonly skipped: number;
  readonly failed: number;
  readonly items: readonly EmailDeliveryItem[];
}

export interface ProcessObservedCaptureInput {
  readonly source: PipelineSourceDescriptor;
  readonly versionId?: string;
  readonly capturedAtIso?: string;
  readonly httpStatus: number | null;
  readonly rawHtml: string;
  readonly extractedText: string;
  readonly provenance: CaptureProvenance;
  readonly extractionConfig?: Partial<ExtractionConfigMetadata>;
  readonly defaultLanguage?: Locale;
  readonly appBaseUrl?: string;
  readonly baselineStore: BaselineStore;
  readonly subscriberDirectory?: SubscriberDirectory;
  readonly explainer?: ChangeExplainer | null;
  readonly emailDispatcher?: IdempotentEmailDispatcher;
  readonly emailProvider?: EmailProvider;
  readonly nowUtc?: Date;
}

export type ChangePipelineResult =
  | {
      readonly status: "preserved_baseline";
      readonly sourceId: string;
      readonly quality: CaptureQuality;
      readonly capture: DocumentCaptureRecord;
      readonly baseline: DocumentCaptureRecord | null;
      readonly changeClassification:
        "insufficient_evidence" | "incomparable_capture_quality";
      readonly reason: string;
      readonly diagnostics: readonly string[];
    }
  | {
      readonly status: "initialized_baseline";
      readonly sourceId: string;
      readonly quality: CaptureQuality;
      readonly capture: DocumentCaptureRecord;
      readonly baseline: DocumentCaptureRecord;
      readonly reason: string;
      readonly diagnostics: readonly string[];
    }
  | {
      readonly status: "no_change";
      readonly sourceId: string;
      readonly quality: CaptureQuality;
      readonly capture: DocumentCaptureRecord;
      readonly baseline: DocumentCaptureRecord;
      readonly diff: DeterministicDiffResult;
      readonly reason: string;
      readonly diagnostics: readonly string[];
    }
  | {
      readonly status: "change_detected";
      readonly sourceId: string;
      readonly quality: CaptureQuality;
      readonly capture: DocumentCaptureRecord;
      readonly previousBaseline: DocumentCaptureRecord;
      readonly baseline: DocumentCaptureRecord;
      readonly diff: DeterministicDiffResult;
      readonly explanation: VerifiedChangeExplanation;
      readonly explanationsByLocale: Readonly<
        Partial<Record<Locale, VerifiedChangeExplanation>>
      >;
      readonly deliveryReport: EmailDeliveryReport;
      readonly reason: string;
      readonly diagnostics: readonly string[];
    };

/**
 * In-memory BaselineStore for deterministic testing and single-node local runs.
 */
export class InMemoryBaselineStore implements BaselineStore {
  private readonly baselines = new Map<string, DocumentCaptureRecord>();
  private readonly lastCheckedBySource = new Map<string, string>();

  public async getBaseline(
    sourceId: string,
  ): Promise<DocumentCaptureRecord | null> {
    return this.baselines.get(sourceId) ?? null;
  }

  public async saveBaseline(
    sourceId: string,
    record: DocumentCaptureRecord,
  ): Promise<void> {
    this.baselines.set(sourceId, record);
    this.lastCheckedBySource.set(sourceId, record.capturedAtIso);
  }

  public async markLastChecked(
    sourceId: string,
    checkedAtIso: string,
  ): Promise<void> {
    this.lastCheckedBySource.set(sourceId, checkedAtIso);
  }

  public getLastChecked(sourceId: string): string | null {
    return this.lastCheckedBySource.get(sourceId) ?? null;
  }
}

/**
 * In-memory SubscriberDirectory for deterministic testing and local runs.
 */
export class InMemorySubscriberDirectory implements SubscriberDirectory {
  private readonly bySource = new Map<string, PipelineSubscriber[]>();

  public setSubscribers(
    sourceId: string,
    subscribers: readonly PipelineSubscriber[],
  ): void {
    this.bySource.set(sourceId, [...subscribers]);
  }

  public async listSubscribersForSource(
    sourceId: string,
  ): Promise<readonly PipelineSubscriber[]> {
    return this.bySource.get(sourceId) ?? [];
  }
}

/**
 * Constructs a configured BYOK / Bedrock explainer from AppConfig,
 * or returns null when disabled or missing credentials (triggering deterministic fallback).
 */
export function createExplainerFromConfig(
  config: AppConfig,
  onUsage?: AiUsageRecorder,
): ChangeExplainer | null {
  if (!config.flags.enableAiExplainer || config.aiProvider === "disabled") {
    return null;
  }

  switch (config.aiProvider) {
    case "anthropic":
      return config.anthropicApiKey
        ? new ByokChangeExplainer({
            provider: "anthropic",
            apiKey: config.anthropicApiKey,
            model: config.aiModel,
            onUsage,
          })
        : null;
    case "openai":
      return config.openaiApiKey
        ? new ByokChangeExplainer({
            provider: "openai",
            apiKey: config.openaiApiKey,
            model: config.aiModel,
            onUsage,
          })
        : null;
    case "gemini":
      return config.geminiApiKey
        ? new ByokChangeExplainer({
            provider: "gemini",
            apiKey: config.geminiApiKey,
            model: config.aiModel,
            onUsage,
          })
        : null;
    case "grok":
      return config.xaiApiKey
        ? new ByokChangeExplainer({
            provider: "grok",
            apiKey: config.xaiApiKey,
            model: config.aiModel,
            onUsage,
          })
        : null;
    case "bedrock":
      return config.awsBearerTokenBedrock
        ? new ByokChangeExplainer({
            provider: "bedrock",
            awsBearerTokenBedrock: config.awsBearerTokenBedrock,
            awsRegion: config.awsRegion,
            model: config.aiModel,
            onUsage,
          })
        : null;
  }
}

function isSubscriberEligible(
  subscriber: PipelineSubscriber,
  nowUtc: Date,
): boolean {
  if (subscriber.status === "paused") {
    return false;
  }
  return isEligibleForNotification(
    subscriber.status,
    subscriber.expiresAtUtc,
    nowUtc,
  );
}

export async function explainInLocale(params: {
  readonly explainer: ChangeExplainer | null | undefined;
  readonly oldText: string;
  readonly newText: string;
  readonly diff: DeterministicDiffResult;
  readonly language: Locale;
  readonly documentTitle: string;
  readonly sourceUrl: string;
}): Promise<VerifiedChangeExplanation> {
  const explainInput = {
    oldText: params.oldText,
    newText: params.newText,
    diff: params.diff,
    language: params.language,
    documentTitle: params.documentTitle,
    sourceUrl: params.sourceUrl,
  };

  if (!params.explainer) {
    return buildDeterministicFallback(explainInput);
  }

  try {
    const candidate = await params.explainer.explain(explainInput);
    if (
      candidate.analysisStatus === "completed" &&
      !hasChangeEvidence(candidate, explainInput)
    ) {
      return buildDeterministicFallback(
        explainInput,
        params.explainer.providerName,
        candidate.model,
      );
    }
    return candidate;
  } catch {
    return buildDeterministicFallback(
      explainInput,
      params.explainer.providerName,
      "fallback",
    );
  }
}

type CaptureResult =
  | Exclude<ChangePipelineResult, { status: "change_detected" }>
  | Omit<
      Extract<ChangePipelineResult, { status: "change_detected" }>,
      "explanation" | "explanationsByLocale" | "deliveryReport"
    >;

// Persist evidence first. A durable store queues recipients in the same transaction.
export async function recordObservedDocument(
  input: ProcessObservedCaptureInput,
): Promise<CaptureResult> {
  const nowUtc = input.nowUtc ?? new Date();
  const capturedAtIso = input.capturedAtIso ?? nowUtc.toISOString();
  const versionId = input.versionId ?? `cap_${randomBytes(8).toString("hex")}`;

  const assessment = assessCaptureQuality({
    httpStatus: input.httpStatus,
    rawHtml: input.rawHtml,
    extractedText: input.extractedText,
    provenance: input.provenance,
    expectedMarkers: input.source.expectedMarkers,
  });

  const normalized = normalizeDocumentText(
    assessment.quality === "complete_capture" ? input.extractedText : "",
  );
  const candidate = createCaptureRecord({
    versionId,
    sourceUrl: input.source.sourceUrl,
    capturedAtIso,
    provenance: input.provenance,
    extractionConfig: {
      javascriptRendered: input.extractionConfig?.javascriptRendered ?? false,
      browserActionsUsed: input.extractionConfig?.browserActionsUsed ?? false,
      httpStatus: input.httpStatus,
      region: input.extractionConfig?.region,
    },
    quality: assessment.quality,
    normalizedText: normalized.normalizedText,
    diagnostics: assessment.diagnostics,
  });

  const previousBaseline = await input.baselineStore.getBaseline(
    input.source.sourceId,
  );
  const decision = evaluateBaselineTransition(previousBaseline, candidate);

  if (decision.action === "preserve_baseline") {
    return {
      status: "preserved_baseline",
      sourceId: input.source.sourceId,
      quality: candidate.quality,
      capture: candidate,
      baseline: decision.nextBaseline,
      changeClassification: decision.changeClassification,
      reason: decision.reason,
      diagnostics: candidate.diagnostics,
    };
  }

  if (decision.action === "initialize_baseline") {
    await input.baselineStore.saveBaseline(
      input.source.sourceId,
      decision.nextBaseline,
    );
    return {
      status: "initialized_baseline",
      sourceId: input.source.sourceId,
      quality: candidate.quality,
      capture: candidate,
      baseline: decision.nextBaseline,
      reason: decision.reason,
      diagnostics: candidate.diagnostics,
    };
  }

  if (decision.changeClassification === "no_material_change") {
    await input.baselineStore.markLastChecked(
      input.source.sourceId,
      capturedAtIso,
    );
    return {
      status: "no_change",
      sourceId: input.source.sourceId,
      quality: candidate.quality,
      capture: candidate,
      baseline: previousBaseline ?? decision.nextBaseline,
      diff: decision.diff,
      reason: decision.reason,
      diagnostics: candidate.diagnostics,
    };
  }

  if (!previousBaseline)
    throw new Error("Missing previous baseline for a material change.");
  await input.baselineStore.saveBaseline(
    input.source.sourceId,
    decision.nextBaseline,
    { previous: previousBaseline, diff: decision.diff },
  );
  return {
    status: "change_detected",
    sourceId: input.source.sourceId,
    quality: candidate.quality,
    capture: candidate,
    previousBaseline,
    baseline: decision.nextBaseline,
    diff: decision.diff,
    reason: decision.reason,
    diagnostics: candidate.diagnostics,
  };
}

export async function processObservedDocumentCapture(
  input: ProcessObservedCaptureInput,
): Promise<ChangePipelineResult> {
  const decision = await recordObservedDocument(input);
  if (decision.status !== "change_detected") return decision;
  const nowUtc = input.nowUtc ?? new Date();
  const oldText = decision.previousBaseline.normalizedText;
  const newText = decision.capture.normalizedText;
  const defaultLocale: Locale = input.defaultLanguage ?? "en";

  const subscribers = input.subscriberDirectory
    ? await input.subscriberDirectory.listSubscribersForSource(
        input.source.sourceId,
      )
    : [];

  const areas = changeAreas(decision.diff);
  const outside = (s: PipelineSubscriber) =>
    classifyChangeAreas(areas, s.country) === "other";
  const requiredLocales = new Set<Locale>();
  for (const sub of subscribers) {
    if (
      sub.emailAlertsEnabled &&
      isSubscriberEligible(sub, nowUtc) &&
      !outside(sub)
    ) {
      requiredLocales.add(sub.alertLanguage);
    }
  }

  const explanationsByLocale: Partial<
    Record<Locale, VerifiedChangeExplanation>
  > = {};
  for (const locale of requiredLocales) {
    explanationsByLocale[locale] = await explainInLocale({
      explainer: input.explainer,
      oldText,
      newText,
      diff: decision.diff,
      language: locale,
      documentTitle: input.source.documentTitle,
      sourceUrl: input.source.sourceUrl,
    });
  }

  const primaryExplanation =
    explanationsByLocale[defaultLocale] ??
    buildDeterministicFallback({
      oldText,
      newText,
      diff: decision.diff,
      language: defaultLocale,
      documentTitle: input.source.documentTitle,
      sourceUrl: input.source.sourceUrl,
    });

  const dispatcher =
    input.emailDispatcher ??
    new IdempotentEmailDispatcher(
      input.emailProvider ?? new LocalEmailProvider(),
    );
  const baseUrl = (input.appBaseUrl ?? "http://localhost:3000").replace(
    /\/+$/,
    "",
  );

  const items: EmailDeliveryItem[] = [];
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const subscriber of subscribers) {
    const recipientHash = hashRecipientForLog(subscriber.email);

    if (!subscriber.emailAlertsEnabled) {
      skipped += 1;
      items.push({
        subscriptionId: subscriber.subscriptionId,
        locale: subscriber.alertLanguage,
        dispatched: false,
        skippedReason: "alerts_disabled",
        recipientHash,
      });
      continue;
    }

    if (!isSubscriberEligible(subscriber, nowUtc) || outside(subscriber)) {
      skipped += 1;
      items.push({
        subscriptionId: subscriber.subscriptionId,
        locale: subscriber.alertLanguage,
        dispatched: false,
        skippedReason: outside(subscriber)
          ? "outside_territory"
          : "ineligible_subscription",
        recipientHash,
      });
      continue;
    }

    const localeExplanation =
      explanationsByLocale[subscriber.alertLanguage] ?? primaryExplanation;
    const notificationKey = `${input.source.sourceId}:${decision.diff.oldSha256.slice(0, 12)}:${decision.diff.newSha256.slice(0, 12)}:${subscriber.subscriptionId}`;
    const viewUrl = `${baseUrl}/${subscriber.alertLanguage}/app?source=${encodeURIComponent(input.source.sourceId)}`;
    const { rawToken } = issueToken({
      userId: subscriber.userId,
      email: subscriber.email,
      purpose: "unsubscribe",
      ttlMs: 365 * 86400000,
      nowMs: nowUtc.getTime(),
    });
    const unsubscribeUrl = `${baseUrl}/api/unsubscribe?token=${encodeURIComponent(rawToken)}&locale=${subscriber.alertLanguage}`;

    const message = renderChangeAlertEmail({
      notificationKey,
      to: subscriber.email,
      locale: subscriber.alertLanguage,
      companyName: input.source.companyName,
      documentTitle: input.source.documentTitle,
      summary: localeExplanation.summary,
      review:
        localeExplanation.analysisStatus === "completed"
          ? localeExplanation
          : undefined,
      detectedAt: decision.capture.capturedAtIso,
      diff: decision.diff,
      viewUrl,
      sourceUrl: input.source.sourceUrl,
      unsubscribeUrl,
    });

    try {
      const dispatchResult = await dispatcher.dispatchIfEligible({
        message,
        isStillSubscribed: () =>
          input.subscriberDirectory?.isSubscriberStillEligible
            ? input.subscriberDirectory.isSubscriberStillEligible(
                subscriber.subscriptionId,
                nowUtc,
              )
            : isSubscriberEligible(subscriber, nowUtc),
      });

      if (dispatchResult.dispatched && dispatchResult.result) {
        sent += 1;
        items.push({
          subscriptionId: subscriber.subscriptionId,
          locale: subscriber.alertLanguage,
          dispatched: true,
          providerMessageId: dispatchResult.result.providerMessageId,
          recipientHash,
        });
      } else {
        skipped += 1;
        items.push({
          subscriptionId: subscriber.subscriptionId,
          locale: subscriber.alertLanguage,
          dispatched: false,
          skippedReason: "deduplicated",
          recipientHash,
        });
      }
    } catch {
      failed += 1;
      items.push({
        subscriptionId: subscriber.subscriptionId,
        locale: subscriber.alertLanguage,
        dispatched: false,
        skippedReason: "send_failed",
        recipientHash,
      });
    }
  }

  return {
    ...decision,
    explanation: primaryExplanation,
    explanationsByLocale,
    deliveryReport: {
      attempted: subscribers.length,
      sent,
      skipped,
      failed,
      items,
    },
  };
}

export const ContextDevWebhookPayloadSchema = z.object({
  delivery_id: z.string().min(1).optional(),
  event_id: z.string().min(1).optional(),
  id: z.string().min(1).optional(),
  event: z
    .enum(["change.detected", "run.completed"])
    .default("change.detected"),
  created_at: z.string().min(1).optional(),
  data: z.object({
    source_id: z.string().min(1).optional(),
    monitor_id: z.string().min(1).optional(),
    source_url: z.string().min(1).optional(),
    url: z.string().min(1).optional(),
    company_name: z.string().min(1).optional(),
    document_title: z.string().min(1).optional(),
    http_status: z.number().int().nullable().optional(),
    raw_html: z.string().optional(),
    extracted_text: z.string().optional(),
    markdown: z.string().optional(),
    content: z.string().optional(),
    version_id: z.string().min(1).optional(),
    captured_at: z.string().min(1).optional(),
    javascript_rendered: z.boolean().optional(),
    browser_actions_used: z.boolean().optional(),
    expected_markers: z.array(z.string().min(1)).optional(),
  }),
});

export type ContextDevWebhookPayload = z.infer<
  typeof ContextDevWebhookPayloadSchema
>;

export interface ContextDevWebhookHandlerDeps {
  readonly webhookSecret: string;
  readonly baselineStore: BaselineStore;
  readonly subscriberDirectory?: SubscriberDirectory;
  readonly explainer?: ChangeExplainer | null;
  readonly emailDispatcher?: IdempotentEmailDispatcher;
  readonly emailProvider?: EmailProvider;
  readonly appBaseUrl?: string;
  readonly nowSeconds?: () => number;
  readonly nowUtc?: () => Date;
  readonly toleranceSeconds?: number;
  /**
   * Optional pluggable durable idempotency hook.
   * Return `true` if `deliveryId` was already processed (duplicate), `false` if newly recorded.
   */
  readonly isDuplicateDelivery?: (
    deliveryId: string,
  ) => Promise<boolean> | boolean;
  readonly seenDeliveryIds?: Set<string>;
}

export interface ContextDevWebhookResponse {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

/**
 * Production Context.dev webhook handler:
 * 1. Reads raw request bytes BEFORE JSON parsing.
 * 2. Verifies `X-Context-Signature` with constant-time HMAC-SHA256 (fail closed 401).
 * 3. Validates JSON payload with Zod and checks replay/idempotency on `delivery_id` / `event_id`.
 * 4. Runs `processObservedDocumentCapture` and returns structured JSON.
 */
export function createContextDevWebhookHandler(
  deps: ContextDevWebhookHandlerDeps,
): (request: Request) => Promise<ContextDevWebhookResponse> {
  const seenDeliveryIds = deps.seenDeliveryIds ?? new Set<string>();

  return async function handleContextDevWebhook(
    request: Request,
  ): Promise<ContextDevWebhookResponse> {
    const rawBody = await readWebhookBody(request);
    if (!rawBody)
      return { status: 400, body: { ok: false, error: "PAYLOAD_TOO_LARGE" } };
    const signatureHeader = request.headers.get("x-context-signature") ?? "";

    if (!deps.webhookSecret || !signatureHeader) {
      return {
        status: 401,
        body: {
          ok: false,
          error: "INVALID_SIGNATURE",
          reason: !deps.webhookSecret ? "MISSING_SECRET" : "MALFORMED_HEADER",
        },
      };
    }

    const nowSeconds = deps.nowSeconds
      ? deps.nowSeconds()
      : Math.floor(Date.now() / 1000);
    const sigCheck = verifyContextWebhookSignature({
      rawBody,
      signatureHeader,
      secret: deps.webhookSecret,
      nowSeconds,
      toleranceSeconds: deps.toleranceSeconds,
    });

    if (!sigCheck.valid) {
      return {
        status: 401,
        body: {
          ok: false,
          error: "INVALID_SIGNATURE",
          reason: sigCheck.reason ?? "DIGEST_MISMATCH",
        },
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody.toString("utf8")) as unknown;
    } catch {
      return {
        status: 400,
        body: { ok: false, error: "INVALID_JSON" },
      };
    }

    const parsed = ContextDevWebhookPayloadSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return {
        status: 400,
        body: {
          ok: false,
          error: "INVALID_PAYLOAD",
          details: parsed.error.issues.map(
            (i) => `${i.path.join(".")}: ${i.message}`,
          ),
        },
      };
    }

    const payload = parsed.data;
    const deliveryId =
      payload.delivery_id ??
      payload.event_id ??
      payload.id ??
      request.headers.get("x-context-delivery-id") ??
      request.headers.get("x-context-event-id") ??
      "";

    if (!deliveryId) {
      return {
        status: 400,
        body: {
          ok: false,
          error: "MISSING_DELIVERY_ID",
        },
      };
    }

    // Replay / idempotency protection (in-memory Set + optional pluggable callback)
    if (seenDeliveryIds.has(deliveryId)) {
      return {
        status: 200,
        body: { ok: true, deduplicated: true, deliveryId },
      };
    }
    if (deps.isDuplicateDelivery) {
      const alreadyProcessed = await deps.isDuplicateDelivery(deliveryId);
      if (alreadyProcessed) {
        seenDeliveryIds.add(deliveryId);
        return {
          status: 200,
          body: { ok: true, deduplicated: true, deliveryId },
        };
      }
    }

    const rawSourceUrl = payload.data.source_url ?? payload.data.url ?? "";
    let canonicalUrl: string;
    let hostname: string;
    try {
      const validated = validateAndNormalizePublicUrl(rawSourceUrl);
      canonicalUrl = validated.canonicalUrl;
      hostname = validated.hostname;
    } catch (err) {
      return {
        status: 400,
        body: {
          ok: false,
          error:
            err instanceof UnsafeUrlError ? err.code : "INVALID_SOURCE_URL",
        },
      };
    }

    const sourceId =
      payload.data.source_id ?? payload.data.monitor_id ?? canonicalUrl;
    const extractedText =
      payload.data.extracted_text ??
      payload.data.markdown ??
      payload.data.content ??
      "";

    seenDeliveryIds.add(deliveryId);
    try {
      const pipelineResult = await processObservedDocumentCapture({
        source: {
          sourceId,
          companyName: payload.data.company_name ?? hostname,
          documentTitle: payload.data.document_title ?? "Monitored Document",
          sourceUrl: canonicalUrl,
          expectedMarkers: payload.data.expected_markers,
        },
        versionId: payload.data.version_id ?? deliveryId,
        capturedAtIso: payload.data.captured_at ?? payload.created_at,
        httpStatus:
          payload.data.http_status === undefined
            ? 200
            : payload.data.http_status,
        rawHtml: payload.data.raw_html ?? "",
        extractedText,
        provenance: "context_dev_monitor",
        extractionConfig: {
          javascriptRendered: payload.data.javascript_rendered ?? true,
          browserActionsUsed: payload.data.browser_actions_used ?? false,
        },
        appBaseUrl: deps.appBaseUrl,
        baselineStore: deps.baselineStore,
        subscriberDirectory: deps.subscriberDirectory,
        explainer: deps.explainer,
        emailDispatcher: deps.emailDispatcher,
        emailProvider: deps.emailProvider,
        nowUtc: deps.nowUtc ? deps.nowUtc() : undefined,
      });

      return {
        status: 200,
        body: {
          ok: true,
          deduplicated: false,
          deliveryId,
          event: payload.event,
          result: pipelineResult,
        },
      };
    } catch (err) {
      seenDeliveryIds.delete(deliveryId);
      throw err;
    }
  };
}
