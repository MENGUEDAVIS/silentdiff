import { randomUUID } from "node:crypto";
import {
  createEmailProvider,
  renderMonitoringEmail,
  type EmailProvider,
} from "@/adapters/email";
import { deliveryToken, hashSingleUseToken } from "@/application/tokens";
import type { AppConfig } from "@/config";
import type { PostgresRepository } from "@/db/repository";

export async function sendAlertTest(
  repository: Pick<PostgresRepository, "monitorNotices">,
  config: AppConfig,
  userId: string,
  provider?: EmailProvider,
) {
  const recipient = await repository.monitorNotices.reserveTest(userId);
  if (!recipient) return "unverified";
  if (!recipient.reserved) return "limited";
  const email = provider ?? createEmailProvider(config);
  const result = await email.send(
    renderMonitoringEmail({
      kind: "test",
      notificationKey: `test:${randomUUID()}`,
      to: recipient.email,
      locale: recipient.language,
      workspaceUrl: `${config.appBaseUrl}/${recipient.language}/app?tab=profile`,
    }),
  );
  return result.provider === "local" ? "local" : "accepted";
}

export async function deliverMonitorNotices(
  repository: PostgresRepository,
  config: AppConfig,
  provider?: EmailProvider,
) {
  let sent = 0,
    failed = 0;
  if ((await repository.getInstanceSettings()).killSwitchActive)
    return { sent, failed };
  const store = repository.monitorNotices;
  let email = provider;
  for (const id of await store.due()) {
    try {
      const notificationKey = `monitor-failure:${id}`;
      const token = deliveryToken(
        config.sessionSecret,
        "unsubscribe",
        notificationKey,
      );
      const target = await store.claim(id, hashSingleUseToken(token));
      if (!target) continue;
      email ??= createEmailProvider(config);
      await email.send(
        renderMonitoringEmail({
          kind: "failure",
          notificationKey,
          to: target.email,
          locale: target.language,
          hostname: new URL(target.sourceUrl).hostname,
          workspaceUrl: `${config.appBaseUrl}/${target.language}/app`,
          unsubscribeUrl: `${config.appBaseUrl}/api/unsubscribe?token=${token}&locale=${target.language}`,
        }),
      );
      await store.sent(id);
      sent++;
    } catch {
      // The claim has already scheduled the next bounded delivery attempt.
      failed++;
    }
  }
  return { sent, failed };
}
