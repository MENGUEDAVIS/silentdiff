import { randomBytes } from "node:crypto";
import type {
  CreateMonitorInput,
  MonitorProvider,
  ProviderMonitorRecord,
  ProviderMonitorRun,
} from "@/application/ports";

/**
 * Deterministic offline MonitorProvider for demo mode and tests.
 * Never makes external network calls or consumes paid Context.dev credits.
 */
export class FixtureMonitorProvider implements MonitorProvider {
  public readonly providerName = "fixture" as const;
  private readonly monitors = new Map<string, ProviderMonitorRecord>();
  private sequence = 0;

  constructor(private readonly maxMonitors = 100) {}

  public async createMonitor(
    input: CreateMonitorInput,
  ): Promise<ProviderMonitorRecord> {
    void input;
    this.sequence += 1;
    const id = `mon_fixture_${this.sequence}`;
    const record: ProviderMonitorRecord = {
      provider: "fixture",
      providerMonitorId: id,
      webhookSecret: `whsec_fixture_${randomBytes(16).toString("hex")}`,
      status: "active",
      initialRunId: `run_fixture_${this.sequence}`,
    };
    this.monitors.set(id, record);
    return record;
  }

  public async pauseMonitor(providerMonitorId: string): Promise<void> {
    const existing = this.monitors.get(providerMonitorId);
    if (existing) {
      this.monitors.set(providerMonitorId, { ...existing, status: "paused" });
    }
  }

  public async deleteMonitor(providerMonitorId: string): Promise<void> {
    this.monitors.delete(providerMonitorId);
  }

  public async listRecentRuns(
    providerMonitorId: string,
  ): Promise<readonly ProviderMonitorRun[]> {
    const existing = this.monitors.get(providerMonitorId);
    if (!existing) return [];
    return [
      {
        runId: existing.initialRunId ?? "run_fixture_1",
        status: "completed",
        completedAtUtc: "2026-12-06T06:00:00Z",
        changeDetected: false,
      },
    ];
  }

  public async getActiveMonitorCount(): Promise<{
    readonly used: number;
    readonly limit: number;
  }> {
    let used = 0;
    for (const m of this.monitors.values()) {
      if (m.status === "active") used += 1;
    }
    return { used, limit: this.maxMonitors };
  }
}
