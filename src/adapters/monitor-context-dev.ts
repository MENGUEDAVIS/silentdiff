import { z } from "zod";
import {
  ProviderError,
  type CreateMonitorInput,
  type MonitorProvider,
  type ProviderMonitorRecord,
  type ProviderMonitorRun,
} from "@/application/ports";

const CreateMonitorResponseSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["active", "paused"]).default("active"),
  initial_run_id: z.string().optional(),
  webhook: z
    .object({
      secret: z.string().min(1),
    })
    .optional(),
});

const MonitorLimitsResponseSchema = z.object({
  monitors_used: z.number().int().min(0),
  monitors_limit: z.number().int().min(0),
});

const MonitorRunsResponseSchema = z.object({
  runs: z
    .array(
      z.object({
        id: z.string(),
        status: z.enum(["completed", "failed", "skipped"]),
        completed_at: z.string().optional(),
        change_detected: z.boolean().optional(),
      }),
    )
    .default([]),
});

export interface ContextDevAdapterOptions {
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

/**
 * Isolated Context.dev Monitors REST adapter.
 * Validates all external responses with Zod and enforces request timeouts.
 */
export class ContextDevMonitorProvider implements MonitorProvider {
  public readonly providerName = "context_dev" as const;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ContextDevAdapterOptions) {
    if (!options.apiKey) {
      throw new ProviderError(
        "MISSING_API_KEY",
        "Context.dev API key is required for ContextDevMonitorProvider.",
      );
    }
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? "https://api.context.dev/v1").replace(
      /\/+$/,
      "",
    );
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async requestJson(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        redirect: "error",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      if (response.status === 402) {
        throw new ProviderError(
          "USAGE_EXCEEDED",
          "Context.dev credit balance exhausted (HTTP 402).",
          402,
        );
      }

      if (!response.ok) {
        throw new ProviderError(
          "PROVIDER_HTTP_ERROR",
          `Context.dev ${method} ${path} failed with HTTP ${response.status}.`,
          response.status,
        );
      }

      if (response.status === 204) return null;
      return (await response.json()) as unknown;
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError(
        "PROVIDER_NETWORK_ERROR",
        err instanceof Error
          ? err.message
          : "Unknown Context.dev network error.",
      );
    } finally {
      clearTimeout(timer);
    }
  }

  public async createMonitor(
    input: CreateMonitorInput,
  ): Promise<ProviderMonitorRecord> {
    const raw = await this.requestJson("POST", "/monitors", {
      mode: "web",
      name: input.name,
      target: {
        type: "page",
        url: input.canonicalUrl,
        normalize_whitespace: true,
      },
      change_detection: { type: "exact" },
      schedule: {
        type: "interval",
        frequency: input.intervalDays,
        unit: "days",
      },
      webhook: {
        url: input.webhookUrl,
        events: ["change.detected", "run.completed"],
        retry: {},
      },
      tags: input.tags ? [...input.tags] : ["silentdiff"],
    });

    const parsed = CreateMonitorResponseSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.webhook?.secret) {
      throw new ProviderError(
        "INVALID_PROVIDER_RESPONSE",
        "Context.dev createMonitor response missing id or webhook.secret.",
      );
    }

    return {
      provider: "context_dev",
      providerMonitorId: parsed.data.id,
      webhookSecret: parsed.data.webhook.secret,
      status: parsed.data.status,
      initialRunId: parsed.data.initial_run_id,
    };
  }

  public async pauseMonitor(providerMonitorId: string): Promise<void> {
    await this.requestJson(
      "PATCH",
      `/monitors/${encodeURIComponent(providerMonitorId)}`,
      {
        status: "paused",
      },
    );
  }

  public async resumeMonitor(providerMonitorId: string): Promise<void> {
    await this.requestJson(
      "PATCH",
      `/monitors/${encodeURIComponent(providerMonitorId)}`,
      {
        status: "active",
      },
    );
  }

  public async deleteMonitor(providerMonitorId: string): Promise<void> {
    await this.requestJson(
      "DELETE",
      `/monitors/${encodeURIComponent(providerMonitorId)}`,
    );
  }

  public async listRecentRuns(
    providerMonitorId: string,
  ): Promise<readonly ProviderMonitorRun[]> {
    const raw = await this.requestJson(
      "GET",
      `/monitors/${encodeURIComponent(providerMonitorId)}/runs?limit=10`,
    );
    const parsed = MonitorRunsResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ProviderError(
        "INVALID_PROVIDER_RESPONSE",
        "Context.dev listRecentRuns returned an unexpected schema.",
      );
    }
    return parsed.data.runs.map((r) => ({
      runId: r.id,
      status: r.status,
      completedAtUtc: r.completed_at ?? "",
      changeDetected: r.change_detected ?? false,
    }));
  }

  public async getActiveMonitorCount(): Promise<{
    readonly used: number;
    readonly limit: number;
  }> {
    const raw = await this.requestJson("GET", "/monitors/limits");
    const parsed = MonitorLimitsResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ProviderError(
        "INVALID_PROVIDER_RESPONSE",
        "Context.dev getActiveMonitorCount returned an unexpected schema.",
      );
    }
    return {
      used: parsed.data.monitors_used,
      limit: parsed.data.monitors_limit,
    };
  }
}
