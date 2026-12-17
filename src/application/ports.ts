export interface CreateMonitorInput {
  readonly name: string;
  readonly canonicalUrl: string;
  readonly webhookUrl: string;
  readonly intervalDays: number;
  readonly tags?: readonly string[];
}

export interface ProviderMonitorRecord {
  readonly provider: "context_dev" | "fixture";
  readonly providerMonitorId: string;
  readonly webhookSecret: string;
  readonly status: "active" | "paused" | "failed";
  readonly initialRunId?: string;
}

export interface ProviderMonitorRun {
  readonly runId: string;
  readonly status: "completed" | "failed" | "skipped";
  readonly completedAtUtc: string;
  readonly changeDetected: boolean;
}

export interface MonitorProvider {
  readonly providerName: "context_dev" | "fixture";
  createMonitor(input: CreateMonitorInput): Promise<ProviderMonitorRecord>;
  pauseMonitor(providerMonitorId: string): Promise<void>;
  deleteMonitor(providerMonitorId: string): Promise<void>;
  listRecentRuns(
    providerMonitorId: string,
  ): Promise<readonly ProviderMonitorRun[]>;
  getActiveMonitorCount(): Promise<{
    readonly used: number;
    readonly limit: number;
  }>;
}

export class ProviderError extends Error {
  public readonly code: string;
  public readonly statusCode: number | undefined;
  constructor(code: string, message: string, statusCode?: number) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.statusCode = statusCode;
  }
}
