export interface UserSubscriptionRecord {
  readonly id: string;
  readonly ownerUserId: string;
  readonly companyName: string;
  readonly documentTitle: string;
  readonly sourceUrl: string;
  readonly status: "active" | "expiring" | "error";
  readonly expiresAt: string;
  readonly isSimulated: boolean;
}

const DEMO_SUBSCRIPTIONS: readonly UserSubscriptionRecord[] = Object.freeze([
  {
    id: "sub_demo_1",
    ownerUserId: "usr_demo_owner",
    companyName: "Northstar Cloud",
    documentTitle: "Pricing & Quotas",
    sourceUrl: "https://northstar-cloud.example/pricing",
    status: "active",
    expiresAt: "2027-01-02",
    isSimulated: true,
  },
  {
    id: "sub_demo_2",
    ownerUserId: "usr_demo_owner",
    companyName: "Horizon Labs",
    documentTitle: "Privacy Policy (EU)",
    sourceUrl: "https://horizon-labs.example/eu/privacy",
    status: "expiring",
    expiresAt: "2026-12-09",
    isSimulated: true,
  },
  {
    id: "sub_other_tenant",
    ownerUserId: "usr_other_tenant",
    companyName: "Private Corp",
    documentTitle: "Confidential Custom URL",
    sourceUrl: "https://private-corp.example/custom-terms",
    status: "active",
    expiresAt: "2027-01-05",
    isSimulated: true,
  },
]);

export function listSubscriptionsForUser(
  userId: string,
): readonly UserSubscriptionRecord[] {
  return DEMO_SUBSCRIPTIONS.filter((s) => s.ownerUserId === userId);
}

/**
 * Enforces strict server-side ownership (OWASP A01 Broken Access Control).
 * Returns "NOT_FOUND" or "FORBIDDEN" if the subscription does not belong to userId.
 */
export function getSubscriptionForUser(
  subscriptionId: string,
  userId: string,
):
  | { readonly ok: true; readonly subscription: UserSubscriptionRecord }
  | { readonly ok: false; readonly reason: "NOT_FOUND" | "FORBIDDEN" } {
  const found = DEMO_SUBSCRIPTIONS.find((s) => s.id === subscriptionId);
  if (!found) return { ok: false, reason: "NOT_FOUND" };
  if (found.ownerUserId !== userId) return { ok: false, reason: "FORBIDDEN" };
  return { ok: true, subscription: found };
}
