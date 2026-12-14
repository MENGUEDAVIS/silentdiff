export type SubscriptionStatus =
  | "pending_verification"
  | "pending_baseline"
  | "active"
  | "expiring"
  | "expired"
  | "cancelled"
  | "error";

export type SubscriptionAction = "renew" | "cancel" | "pause" | "resume";
export function renewalDate(
  expiresAt: string,
  termDays: number,
  now: Date,
): Date {
  return computeExpiryUtc(
    new Date(Math.max(Date.parse(expiresAt), now.getTime())),
    termDays,
  );
}

export type SubscriptionEvent =
  | "EMAIL_VERIFIED"
  | "BASELINE_CAPTURED"
  | "BASELINE_FAILED"
  | "ENTER_EXPIRY_WINDOW"
  | "EXPIRE_TERM"
  | "MANUAL_RENEW"
  | "CANCEL";

export class InvalidStateTransitionError extends Error {
  public readonly code = "INVALID_STATE_TRANSITION";
  constructor(from: SubscriptionStatus, event: SubscriptionEvent) {
    super(`Cannot apply event ${event} to subscription in status ${from}`);
    this.name = "InvalidStateTransitionError";
  }
}

const TRANSITIONS: Record<
  SubscriptionStatus,
  Partial<Record<SubscriptionEvent, SubscriptionStatus>>
> = {
  pending_verification: {
    EMAIL_VERIFIED: "pending_baseline",
    CANCEL: "cancelled",
  },
  pending_baseline: {
    BASELINE_CAPTURED: "active",
    BASELINE_FAILED: "error",
    CANCEL: "cancelled",
  },
  active: {
    ENTER_EXPIRY_WINDOW: "expiring",
    EXPIRE_TERM: "expired",
    MANUAL_RENEW: "active",
    CANCEL: "cancelled",
  },
  expiring: {
    EXPIRE_TERM: "expired",
    MANUAL_RENEW: "active",
    CANCEL: "cancelled",
  },
  expired: {
    MANUAL_RENEW: "active",
  },
  cancelled: {},
  error: {
    BASELINE_CAPTURED: "active",
    CANCEL: "cancelled",
  },
};

export const HOSTED_TERM_DAYS = 30;
export const REMINDER_LEAD_DAYS = 3;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function transitionSubscription(
  current: SubscriptionStatus,
  event: SubscriptionEvent,
): SubscriptionStatus {
  const next = TRANSITIONS[current][event];
  if (!next) {
    throw new InvalidStateTransitionError(current, event);
  }
  return next;
}

export function computeExpiryUtc(
  activatedAtUtc: Date,
  termDays: number = HOSTED_TERM_DAYS,
): Date {
  return new Date(activatedAtUtc.getTime() + termDays * MS_PER_DAY);
}

/**
 * Determines whether a subscription is eligible to receive a change alert
 * at dispatch time (enforces strict active/expiring + non-expired UTC check).
 */
export function isEligibleForNotification(
  status: SubscriptionStatus,
  expiresAtUtc: Date | null,
  nowUtc: Date,
): boolean {
  if (status !== "active" && status !== "expiring") return false;
  if (!expiresAtUtc) return false;
  return nowUtc.getTime() < expiresAtUtc.getTime();
}

/**
 * Determines whether an upstream shared monitor can be stopped after its
 * grace period: only when zero active/expiring subscriptions remain AND
 * the source is not pinned to the public catalogue.
 */
export function shouldStopUpstreamMonitor(params: {
  readonly activeSubscriptionCount: number;
  readonly isPublicCataloguePinned: boolean;
  readonly lastSubscriptionEndedAtUtc: Date | null;
  readonly nowUtc: Date;
  readonly gracePeriodHours: number;
}): boolean {
  if (params.isPublicCataloguePinned) return false;
  if (params.activeSubscriptionCount > 0) return false;
  if (!params.lastSubscriptionEndedAtUtc) return true;
  const elapsedMs =
    params.nowUtc.getTime() - params.lastSubscriptionEndedAtUtc.getTime();
  return elapsedMs >= params.gracePeriodHours * 60 * 60 * 1000;
}
