import { nextCheckTime } from "@/domain/check-schedule";
import { resolveCompanyIcon } from "@/adapters/brand-context-dev";
import type { AppConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import {
  listUserSubscriptions,
  type LiveSubscription,
} from "@/application/runtime-state";
import type { UserSubscriptionWithSourceRecord } from "@/db/repository";

export function toLiveSubscription(
  subscription: UserSubscriptionWithSourceRecord,
): LiveSubscription {
  const due = nextCheckTime({
    lastCheckedAtIso: subscription.lastCheckedAt,
    checkFrequency: subscription.checkFrequency,
    recheckAt: subscription.recheckAt,
  });
  const scheduled =
    subscription.sourceStatus === "active" &&
    (subscription.status === "active" || subscription.status === "expiring") &&
    due !== null &&
    due < Date.parse(subscription.expiresAt);
  return {
    id: subscription.id,
    ownerUserId: subscription.userId,
    sharedSourceId: subscription.sharedSourceId,
    companyName: subscription.companyName,
    domain: subscription.domain,
    ...resolveCompanyIcon(subscription.canonicalUrl, subscription),
    documentTitle: subscription.documentTitle,
    category: subscription.category,
    sourceUrl: subscription.canonicalUrl,
    status: subscription.status,
    monitoringStatus: subscription.sourceStatus,
    expiresAt: subscription.expiresAt,
    lastCheckedAt: subscription.lastCheckedAt ?? "",
    lastFailedAt: subscription.lastFailedAt,
    nextCheckAt: scheduled ? new Date(due).toISOString() : null,
  };
}

export async function listSubscriptionsForUser(
  userId: string,
  config: AppConfig,
) {
  return config.demoMode
    ? listUserSubscriptions(userId)
    : (await getRuntimePostgresRepository().listUserSubscriptions(userId)).map(
        toLiveSubscription,
      );
}
