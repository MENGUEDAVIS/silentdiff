import { silentTips } from "@/i18n/silent-tips";
import {
  createEmailProvider,
  renderWeeklyTip,
  type EmailProvider,
} from "@/adapters/email";
import { deliveryToken, hashSingleUseToken } from "./tokens";
import type { AppConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import type { WeeklyTipsStore } from "@/db/weekly-tips";

export function weeklyTipsAvailable(config: AppConfig) {
  return (
    !config.demoMode &&
    config.emailProvider === "resend" &&
    !!config.resendApiKey?.trim()
  );
}

export async function weeklyTipsPreference(config: AppConfig, id: string) {
  return config.demoMode
    ? { enabled: false, language: null, consentedAt: null }
    : getRuntimePostgresRepository().readingProfiles.weeklyTips.get(id);
}

// Editorial rotation shared by everyone. No reading history, prompts or AI.
const week = 7 * 24 * 60 * 60 * 1000;
export async function deliverWeeklyTips(
  store: Pick<WeeklyTipsStore, "due" | "claim">,
  config: AppConfig,
  provider?: EmailProvider,
) {
  let sent = 0,
    failed = 0;
  if (config.demoMode || (!provider && !weeklyTipsAvailable(config)))
    return { sent, failed };
  let email = provider;
  for (const id of await store.due()) {
    try {
      email ??= createEmailProvider(config);
      const token = deliveryToken(
        config.sessionSecret,
        "unsubscribe",
        "weekly-tips:" + id,
      );
      const recipient = await store.claim(id, hashSingleUseToken(token));
      if (!recipient) continue;
      const { language, claimedAt } = recipient;
      const index = Math.floor(
        (claimedAt.getTime() - Date.UTC(1970, 0, 5)) / week,
      );
      const tips = silentTips(language);
      const tip = tips[index % tips.length];
      if (!tip) throw Error("Missing weekly tip");
      await email.send(
        renderWeeklyTip({
          to: recipient.email,
          locale: language,
          title: tip.title,
          body: tip.body,
          notificationKey: `weekly-tips:${id}:${index}`,
          unsubscribeUrl: `${config.appBaseUrl}/api/unsubscribe/tips?token=${token}&locale=${language}`,
        }),
      );
      sent++;
    } catch {
      failed++;
    }
  }
  return { sent, failed };
}
