import { randomBytes } from "node:crypto";
import type { AtomicBudgetLedger } from "@/application/budget";
import type {
  MonitorProvider,
  ProviderMonitorRecord,
} from "@/application/ports";
import { validateAndNormalizePublicUrl } from "@/domain/url";

export interface SharedMonitorBinding {
  readonly configFingerprint: string;
  readonly canonicalUrl: string;
  readonly watchRouteToken: string;
  readonly providerMonitor: ProviderMonitorRecord;
}

/**
 * Ensures concurrent subscription requests for the same canonical URL/config
 * share exactly ONE upstream monitor and ONE credit reservation.
 */
export class SharedMonitorCoordinator {
  private readonly activeByFingerprint = new Map<
    string,
    SharedMonitorBinding
  >();
  private readonly inFlightByFingerprint = new Map<
    string,
    Promise<SharedMonitorBinding>
  >();

  constructor(
    private readonly provider: MonitorProvider,
    private readonly budget: AtomicBudgetLedger,
    private readonly webhookBaseUrl: string,
  ) {}

  public async ensureMonitorForUrl(params: {
    readonly rawUrl: string;
    readonly displayName: string;
    readonly intervalDays?: number;
  }): Promise<{
    readonly binding: SharedMonitorBinding;
    readonly created: boolean;
  }> {
    const normalized = validateAndNormalizePublicUrl(params.rawUrl);
    const existing = this.activeByFingerprint.get(normalized.configFingerprint);
    if (existing) {
      return { binding: existing, created: false };
    }

    const inFlight = this.inFlightByFingerprint.get(
      normalized.configFingerprint,
    );
    if (inFlight) {
      return { binding: await inFlight, created: false };
    }

    const creationPromise = (async (): Promise<SharedMonitorBinding> => {
      const reservation = this.budget.reserve({
        credits: 1,
        addsMonitor: true,
      });

      const watchRouteToken = `watch_${randomBytes(12).toString("hex")}`;
      try {
        const providerMonitor = await this.provider.createMonitor({
          name: params.displayName,
          canonicalUrl: normalized.canonicalUrl,
          webhookUrl: `${this.webhookBaseUrl.replace(/\/+$/, "")}/api/webhooks/context/${watchRouteToken}`,
          intervalDays: params.intervalDays ?? 1,
        });

        const binding: SharedMonitorBinding = Object.freeze({
          configFingerprint: normalized.configFingerprint,
          canonicalUrl: normalized.canonicalUrl,
          watchRouteToken,
          providerMonitor,
        });
        this.activeByFingerprint.set(normalized.configFingerprint, binding);
        return binding;
      } catch (err) {
        this.budget.refund(reservation.reservationId, true);
        throw err;
      } finally {
        this.inFlightByFingerprint.delete(normalized.configFingerprint);
      }
    })();

    this.inFlightByFingerprint.set(
      normalized.configFingerprint,
      creationPromise,
    );
    const binding = await creationPromise;
    return { binding, created: true };
  }
}
