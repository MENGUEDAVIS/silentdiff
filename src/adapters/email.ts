import { createHash } from "node:crypto";
import type { Locale } from "@/i18n/messages";

export interface EmailMessage {
  readonly notificationKey: string;
  readonly to: string;
  readonly locale: Locale;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly unsubscribeUrl: string;
}

export interface EmailSendResult {
  readonly provider: "resend" | "local";
  readonly providerMessageId: string;
  readonly recipientHash: string;
}

export interface EmailProvider {
  readonly providerName: "resend" | "local";
  send(message: EmailMessage): Promise<EmailSendResult>;
}

/**
 * Hashes recipient email for safe structured logging (never log raw email addresses).
 */
export function hashRecipientForLog(email: string): string {
  return createHash("sha256")
    .update(email.trim().toLowerCase(), "utf8")
    .digest("hex")
    .slice(0, 16);
}

/**
 * Builds accessible bilingual (EN/FR) change-alert email content (HTML + plaintext).
 */
export function renderChangeAlertEmail(params: {
  readonly notificationKey: string;
  readonly to: string;
  readonly locale: Locale;
  readonly companyName: string;
  readonly documentTitle: string;
  readonly summary: string;
  readonly viewUrl: string;
  readonly sourceUrl: string;
  readonly unsubscribeUrl: string;
}): EmailMessage {
  const isFr = params.locale === "fr";
  const subject = isFr
    ? `[SilentDiff] Changement observé : ${params.companyName} (${params.documentTitle})`
    : `[SilentDiff] Observed change: ${params.companyName} (${params.documentTitle})`;

  const text = isFr
    ? [
        `${params.companyName} (${params.documentTitle})`,
        "",
        params.summary,
        "",
        `Voir le comparateur : ${params.viewUrl}`,
        `Source officielle : ${params.sourceUrl}`,
        "",
        "Ceci est un suivi automatisé de changements publics et ne constitue pas un avis juridique.",
        `Se désabonner en un clic : ${params.unsubscribeUrl}`,
      ].join("\n")
    : [
        `${params.companyName} (${params.documentTitle})`,
        "",
        params.summary,
        "",
        `Inspect comparison: ${params.viewUrl}`,
        `Official source: ${params.sourceUrl}`,
        "",
        "This is an automated record of observed public changes and is not legal advice.",
        `One-click unsubscribe: ${params.unsubscribeUrl}`,
      ].join("\n");

  const escapeHtml = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  const html = `<!doctype html><html lang="${params.locale}"><body style="font-family:system-ui,sans-serif;color:#0b111a;max-width:600px;margin:0 auto;padding:24px;">
<h2 style="margin:0 0 12px;">${escapeHtml(params.companyName)}: ${escapeHtml(params.documentTitle)}</h2>
<p style="line-height:1.6;color:#334155;">${escapeHtml(params.summary)}</p>
<p style="margin:20px 0;"><a href="${escapeHtml(params.viewUrl)}" style="display:inline-block;padding:10px 18px;border-radius:9999px;background:#1d5bff;color:#ffffff;text-decoration:none;font-weight:600;">${isFr ? "Voir le changement et le diff" : "Review change and diff"}</a></p>
<p style="font-size:13px;color:#64748b;">${isFr ? "Source officielle" : "Official source"}: <a href="${escapeHtml(params.sourceUrl)}">${escapeHtml(params.sourceUrl)}</a></p>
<hr style="border:0;border-top:1px solid #e2e8f0;margin:20px 0;"/>
<p style="font-size:12px;color:#64748b;">${isFr ? "Ne constitue pas un avis juridique." : "Not legal advice."} <a href="${escapeHtml(params.unsubscribeUrl)}">${isFr ? "Se désabonner" : "Unsubscribe"}</a></p>
</body></html>`;

  return {
    notificationKey: params.notificationKey,
    to: params.to,
    locale: params.locale,
    subject,
    html,
    text,
    unsubscribeUrl: params.unsubscribeUrl,
  };
}

/**
 * Builds accessible bilingual (EN/FR) password-reset email content (HTML + plaintext).
 */
export function renderPasswordResetEmail(params: {
  readonly notificationKey: string;
  readonly to: string;
  readonly locale: Locale;
  readonly resetUrl: string;
  readonly expiresMinutes: number;
  readonly unsubscribeUrl: string;
}): EmailMessage {
  const isFr = params.locale === "fr";
  const subject = isFr
    ? "[SilentDiff] Réinitialisation de votre mot de passe"
    : "[SilentDiff] Reset your password";

  const text = isFr
    ? [
        "Vous avez demandé la réinitialisation du mot de passe de votre compte SilentDiff.",
        "",
        `Choisir un nouveau mot de passe : ${params.resetUrl}`,
        "",
        `Ce lien à usage unique expire dans ${params.expiresMinutes} minutes.`,
        "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet email.",
      ].join("\n")
    : [
        "You requested a password reset for your SilentDiff account.",
        "",
        `Set a new password: ${params.resetUrl}`,
        "",
        `This single-use link expires in ${params.expiresMinutes} minutes.`,
        "If you did not request this change, you can safely ignore this email.",
      ].join("\n");

  const escapeHtml = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  const html = `<!doctype html><html lang="${params.locale}"><body style="font-family:system-ui,sans-serif;color:#0b111a;max-width:600px;margin:0 auto;padding:24px;">
<h2 style="margin:0 0 12px;">${isFr ? "Réinitialiser votre mot de passe" : "Reset your password"}</h2>
<p style="line-height:1.6;color:#334155;">${isFr ? "Cliquez sur le bouton ci-dessous pour définir un nouveau mot de passe pour votre compte SilentDiff." : "Click the button below to choose a new password for your SilentDiff account."}</p>
<p style="margin:20px 0;"><a href="${escapeHtml(params.resetUrl)}" style="display:inline-block;padding:10px 18px;border-radius:9999px;background:#1d5bff;color:#ffffff;text-decoration:none;font-weight:600;">${isFr ? "Définir un nouveau mot de passe" : "Set new password"}</a></p>
<p style="font-size:13px;color:#64748b;">${isFr ? `Ce lien à usage unique expire dans ${params.expiresMinutes} minutes.` : `This single-use link expires in ${params.expiresMinutes} minutes.`}</p>
<p style="font-size:12px;color:#64748b;">${isFr ? "Si vous n'êtes pas à l'origine de cette demande, ignorez cet email." : "If you did not request this reset, ignore this email."}</p>
</body></html>`;

  return {
    notificationKey: params.notificationKey,
    to: params.to,
    locale: params.locale,
    subject,
    html,
    text,
    unsubscribeUrl: params.unsubscribeUrl,
  };
}

declare global {
  var __silentdiffLocalEmailProviderV1: LocalEmailProvider | undefined;
}

export function getSharedLocalEmailProvider(): LocalEmailProvider {
  if (!globalThis.__silentdiffLocalEmailProviderV1) {
    globalThis.__silentdiffLocalEmailProviderV1 = new LocalEmailProvider();
  }
  return globalThis.__silentdiffLocalEmailProviderV1;
}

export function createEmailProvider(options: {
  readonly emailProvider: "local" | "resend" | "smtp";
  readonly resendApiKey: string | undefined;
  readonly emailFrom: string;
}): EmailProvider {
  if (options.emailProvider === "resend" && options.resendApiKey) {
    return new ResendEmailProvider({
      apiKey: options.resendApiKey,
      from: options.emailFrom,
    });
  }
  return getSharedLocalEmailProvider();
}

export class ResendEmailProvider implements EmailProvider {
  public readonly providerName = "resend" as const;

  constructor(
    private readonly options: {
      readonly apiKey: string;
      readonly from: string;
      readonly fetchImpl?: typeof fetch;
    },
  ) {}

  public async send(message: EmailMessage): Promise<EmailSendResult> {
    const fetchFn = this.options.fetchImpl ?? fetch;
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": message.notificationKey,
      },
      body: JSON.stringify({
        from: this.options.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        headers: {
          "List-Unsubscribe": `<${message.unsubscribeUrl}>`,
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Resend API failed with HTTP ${res.status}`);
    }
    const body = (await res.json()) as { id?: string };
    return {
      provider: "resend",
      providerMessageId: body.id ?? message.notificationKey,
      recipientHash: hashRecipientForLog(message.to),
    };
  }
}

export class LocalEmailProvider implements EmailProvider {
  public readonly providerName = "local" as const;
  public readonly sent: EmailMessage[] = [];

  public async send(message: EmailMessage): Promise<EmailSendResult> {
    this.sent.push(message);
    return {
      provider: "local",
      providerMessageId: `local_${this.sent.length}`,
      recipientHash: hashRecipientForLog(message.to),
    };
  }
}

/**
 * Durable idempotent dispatcher: checks live subscription eligibility at dispatch
 * time (so unsubscribing mid-queue stops delivery) and deduplicates by notificationKey.
 */
export class IdempotentEmailDispatcher {
  private readonly deliveredKeys = new Set<string>();

  constructor(private readonly provider: EmailProvider) {}

  public async dispatchIfEligible(params: {
    readonly message: EmailMessage;
    readonly isStillSubscribed: () => boolean;
  }): Promise<{ readonly dispatched: boolean; readonly result?: EmailSendResult }> {
    if (this.deliveredKeys.has(params.message.notificationKey)) {
      return { dispatched: false };
    }
    if (!params.isStillSubscribed()) {
      return { dispatched: false };
    }
    const result = await this.provider.send(params.message);
    this.deliveredKeys.add(params.message.notificationKey);
    return { dispatched: true, result };
  }
}
