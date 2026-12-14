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
