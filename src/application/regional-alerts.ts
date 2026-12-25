import {
  createEmailProvider,
  regionalMessage,
  type EmailProvider,
} from "@/adapters/email";
import type { AppConfig } from "@/config";
import { cameroon } from "@/data/cameroon";
import type { RegionalStore } from "@/db/regional";
import { observatoryPath } from "@/domain/observatory-path";
import { deliveryToken, hashSingleUseToken } from "./tokens";

export function regionalEnabled(config: AppConfig) {
  return (
    !config.demoMode &&
    config.flags.enableBeforeYouAgree &&
    !!config.contextDevApiKey
  );
}
export function regionalMailAvailable(config: AppConfig) {
  return (
    regionalEnabled(config) &&
    config.emailProvider === "resend" &&
    !!config.resendApiKey?.trim()
  );
}
export async function deliverRegional(
  store: RegionalStore,
  config: AppConfig,
  provider?: EmailProvider,
) {
  let failed = 0,
    sent = 0;
  if (!provider && !regionalMailAvailable(config)) return { failed, sent };
  for (const { id } of await store.due()) {
    try {
      const notificationKey = "regional:" + id;
      const token = deliveryToken(
        config.sessionSecret,
        "unsubscribe",
        notificationKey,
      );
      const delivery = await store.claim(id, hashSingleUseToken(token));
      if (!delivery) continue;
      const source = cameroon.find((s) => s.url === delivery.url);
      if (!source) throw new Error("Unlisted source");
      const { email, locale, summary } = delivery;
      provider ??= createEmailProvider(config);
      await provider.send(
        regionalMessage({
          notificationKey,
          to: email,
          locale,
          name: source.name,
          summary,
          viewUrl: config.appBaseUrl + observatoryPath(locale, source.id),
          unsubscribeUrl: `${config.appBaseUrl}/api/unsubscribe?token=${token}&locale=${locale}`,
        }),
      );
      await store.sent(id);
      sent++;
    } catch {
      // The database claim reserves a bounded retry and a stable provider key.
      failed++;
    }
  }
  return { sent, failed };
}
