export class BudgetExceededError extends Error {
  public readonly code:
    | "KILL_SWITCH_ACTIVE"
    | "BUDGET_STATE_UNKNOWN"
    | "MONTHLY_CREDIT_CAP_EXCEEDED"
    | "ACTIVE_MONITOR_CAP_EXCEEDED";
  constructor(
    code:
      | "KILL_SWITCH_ACTIVE"
      | "BUDGET_STATE_UNKNOWN"
      | "MONTHLY_CREDIT_CAP_EXCEEDED"
      | "ACTIVE_MONITOR_CAP_EXCEEDED",
    message: string,
  ) {
    super(message);
    this.name = "BudgetExceededError";
    this.code = code;
  }
}

export interface BudgetThresholdAlert {
  readonly thresholdPercent: 50 | 80 | 95;
  readonly usedCredits: number;
  readonly monthlyCap: number;
}

export interface BudgetReservation {
  readonly reservationId: string;
  readonly creditsReserved: number;
  readonly thresholdAlert: BudgetThresholdAlert | null;
}

export interface BudgetLedgerOptions {
  readonly monthlyCreditCap: number;
  readonly maxActiveMonitors: number;
  readonly killSwitchActive: boolean;
  readonly budgetStateKnown?: boolean;
}

/**
 * Atomic credit & active-monitor reservation ledger.
 * Fails closed when kill switch is active or budget state is unknown.
 * Serializes concurrent reservations so parallel requests cannot bypass caps.
 */
export class AtomicBudgetLedger {
  private usedCredits = 0;
  private activeMonitors = 0;
  private sequence = 0;
  private readonly alertedThresholds = new Set<50 | 80 | 95>();
  private readonly reservations = new Map<string, number>();

  constructor(private readonly options: BudgetLedgerOptions) {}

  public reserve(params: {
    readonly credits: number;
    readonly addsMonitor?: boolean;
  }): BudgetReservation {
    if (this.options.killSwitchActive) {
      throw new BudgetExceededError(
        "KILL_SWITCH_ACTIVE",
        "Global monitoring kill switch is active. New billable operations are blocked.",
      );
    }

    if (this.options.budgetStateKnown === false) {
      throw new BudgetExceededError(
        "BUDGET_STATE_UNKNOWN",
        "Budget state is unknown. Failing closed to protect credits.",
      );
    }

    if (
      params.addsMonitor &&
      this.activeMonitors + 1 > this.options.maxActiveMonitors
    ) {
      throw new BudgetExceededError(
        "ACTIVE_MONITOR_CAP_EXCEEDED",
        `Active monitor cap (${this.options.maxActiveMonitors}) reached.`,
      );
    }

    if (this.usedCredits + params.credits > this.options.monthlyCreditCap) {
      throw new BudgetExceededError(
        "MONTHLY_CREDIT_CAP_EXCEEDED",
        `Monthly credit cap (${this.options.monthlyCreditCap}) would be exceeded.`,
      );
    }

    this.usedCredits += params.credits;
    if (params.addsMonitor) {
      this.activeMonitors += 1;
    }

    this.sequence += 1;
    const reservationId = `res_${this.sequence}`;
    this.reservations.set(reservationId, params.credits);

    const thresholdAlert = this.checkThresholdAlert();
    return {
      reservationId,
      creditsReserved: params.credits,
      thresholdAlert,
    };
  }

  public refund(reservationId: string, releaseMonitor = false): void {
    const amount = this.reservations.get(reservationId);
    if (amount === undefined) return;
    this.usedCredits = Math.max(0, this.usedCredits - amount);
    if (releaseMonitor) {
      this.activeMonitors = Math.max(0, this.activeMonitors - 1);
    }
    this.reservations.delete(reservationId);
  }

  public getSnapshot(): {
    readonly usedCredits: number;
    readonly activeMonitors: number;
    readonly remainingCredits: number;
  } {
    return {
      usedCredits: this.usedCredits,
      activeMonitors: this.activeMonitors,
      remainingCredits: Math.max(
        0,
        this.options.monthlyCreditCap - this.usedCredits,
      ),
    };
  }

  private checkThresholdAlert(): BudgetThresholdAlert | null {
    if (this.options.monthlyCreditCap <= 0) return null;
    const pct = (this.usedCredits / this.options.monthlyCreditCap) * 100;
    for (const threshold of [95, 80, 50] as const) {
      if (pct >= threshold && !this.alertedThresholds.has(threshold)) {
        this.alertedThresholds.add(threshold);
        return {
          thresholdPercent: threshold,
          usedCredits: this.usedCredits,
          monthlyCap: this.options.monthlyCreditCap,
        };
      }
    }
    return null;
  }
}
