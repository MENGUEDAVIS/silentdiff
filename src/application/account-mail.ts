import { randomUUID } from "node:crypto";
import {
  createEmailProvider,
  renderPasswordResetEmail,
  renderVerificationEmail,
  getSharedLocalEmailProvider,
  type EmailProvider,
} from "@/adapters/email";
import {
  deliveryToken,
  hashSingleUseToken,
  issueToken,
} from "@/application/tokens";
import { getUserAuthStore } from "@/application/user-auth-store";
import { ConfigError, type AppConfig } from "@/config";
import type { AccountMailPurpose, AccountMailStore } from "@/db/account-mail";
import { getRuntimePostgresRepository } from "@/db/runtime";
import type { Locale } from "@/i18n/messages";

type MailResult = "sent" | "queued" | "limited" | "unavailable";
interface AccountMessage {
  purpose: AccountMailPurpose;
  locale: Locale;
  email: string;
}

function render(
  config: AppConfig,
  input: AccountMessage,
  id: string,
  token: string,
  unsubscribe: string,
) {
  const { appBaseUrl } = config;
  const { locale, purpose, email } = input;
  const common = {
    notificationKey: `${purpose}:${id}`,
    to: email,
    locale,
    unsubscribeUrl: `${appBaseUrl}/api/unsubscribe?token=${unsubscribe}&locale=${locale}`,
  };
  return purpose === "verify_email"
    ? renderVerificationEmail({
        ...common,
        verifyUrl: `${appBaseUrl}/api/auth/verify-email?token=${token}&locale=${locale}`,
      })
    : renderPasswordResetEmail({
        ...common,
        resetUrl: `${appBaseUrl}/${locale}/reset-password?token=${token}`,
        expiresMinutes: 60,
      });
}

export async function deliverAccountMail(
  config: AppConfig,
  store: AccountMailStore,
  id: string,
  provider?: EmailProvider,
): Promise<MailResult> {
  const mail = await store.claim(id);
  if (!mail) return "limited";
  const token = deliveryToken(config.sessionSecret, mail.purpose, id);
  if (hashSingleUseToken(token) !== mail.hash) {
    await store.finish(id);
    return "unavailable";
  }
  const message = render(
    config,
    mail,
    id,
    token,
    deliveryToken(config.sessionSecret, "unsubscribe", id),
  );
  try {
    await (provider ?? createEmailProvider(config)).send(message);
  } catch (error) {
    return error instanceof ConfigError ? "unavailable" : "queued";
  }
  await store.finish(id);
  return "sent";
}

export async function requestAccountMail(
  config: AppConfig,
  input: AccountMessage & { userId: string },
  store?: AccountMailStore,
  provider?: EmailProvider,
): Promise<MailResult> {
  const id = randomUUID();
  const { userId, email, purpose, locale } = input;
  const ttlMs = (purpose === "verify_email" ? 24 : 1) * 3600000;
  try {
    if (config.demoMode) {
      const token = issueToken({ userId, email, purpose, ttlMs });
      const unsubscribe = issueToken({
        userId,
        email,
        purpose: "unsubscribe",
        ttlMs: 90 * 86400000,
      });
      await getSharedLocalEmailProvider().send(
        render(config, input, id, token.rawToken, unsubscribe.rawToken),
      );
      return "sent";
    }
    const queue = store ?? getRuntimePostgresRepository().accountMail;
    const accepted = await queue.enqueue({
      id,
      purpose,
      userId,
      locale,
      ttlMs,
      tokenHash: hashSingleUseToken(
        deliveryToken(config.sessionSecret, purpose, id),
      ),
      unsubscribeHash: hashSingleUseToken(
        deliveryToken(config.sessionSecret, "unsubscribe", id),
      ),
    });
    if (!accepted) return "limited";
    return await deliverAccountMail(config, queue, id, provider);
  } catch {
    console.error("Could not prepare account email.");
    return "unavailable";
  }
}

export async function applyAccountLink(
  config: AppConfig,
  token: string,
  purpose: "unsubscribe" | "verify_email",
  userId?: string,
) {
  if (!config.demoMode)
    return getRuntimePostgresRepository().accountMail.apply(
      hashSingleUseToken(token),
      purpose,
      userId,
    );
  const auth = getUserAuthStore();
  const consumed = await auth.consumeToken({
    rawToken: token,
    expectedPurpose: purpose,
    expectedUserId: userId,
  });
  if (!consumed) return false;
  return Boolean(
    purpose === "verify_email"
      ? await auth.markUserEmailVerified(consumed.userId)
      : await auth.disableUserEmailAlerts(consumed.userId),
  );
}
