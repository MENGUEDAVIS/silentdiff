import type { LiveSubscription } from "@/application/runtime-state";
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
    logoUrl: subscription.logoUrl,
    invertInDark: subscription.invertInDark,
    documentTitle: subscription.documentTitle,
    category: subscription.category,
    sourceUrl: subscription.canonicalUrl,
    status: subscription.status,
    monitoringStatus: subscription.sourceStatus,
    expiresAt: subscription.expiresAt,
    lastCheckedAt: subscription.lastCheckedAt ?? "",
  };
}
