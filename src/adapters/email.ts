import {
  selectChangeExcerpts,
  type AlertReview,
} from "@/domain/change-highlights";
import { displayDate } from "@/i18n/workspace";
import { ConfigError, type AppConfig } from "@/config";
import type { DeterministicDiffResult } from "@/domain/diff";
import { z } from "zod";
import { createHash } from "node:crypto";
import { DELETION_CODE_MINUTES } from "@/domain/account-deletion";
import type { Locale } from "@/i18n/messages";

export interface EmailMessage {
  readonly notificationKey: string;
  readonly to: string;
  readonly locale: Locale;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly unsubscribeUrl?: string;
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

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const RADAR_LOGO_SVG = `<svg width="24" height="24" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="SilentDiff" style="vertical-align:middle;display:inline-block;">
  <circle cx="16" cy="16" r="14" stroke="#1d5bff" stroke-width="2.2"/>
  <circle cx="16" cy="16" r="8.5" stroke="#1d5bff" stroke-width="1.8" stroke-opacity="0.55"/>
  <path d="M16 16L25.5 9.5" stroke="#1d5bff" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="16" cy="16" r="2.6" fill="#1d5bff"/>
</svg>`;

function renderEmailShell(params: {
  readonly locale: Locale;
  readonly preheader: string;
  readonly title: string;
  readonly bodyHtml: string;
  readonly ctaLabel?: string;
  readonly ctaUrl?: string;
  readonly footerHtml: string;
}): string {
  return `<!doctype html>
<html lang="${params.locale}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:32px 16px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0b111a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(params.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="padding:22px 28px;border-bottom:1px solid #f1f5f9;">
        <table role="presentation" cellspacing="0" cellpadding="0">
          <tr>
            <td style="padding-right:10px;">${RADAR_LOGO_SVG}</td>
            <td style="font-size:16px;font-weight:700;letter-spacing:-0.02em;color:#0b111a;">SilentDiff</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;letter-spacing:-0.02em;color:#0b111a;">${escapeHtml(params.title)}</h1>
        ${params.bodyHtml}
        ${
          params.ctaUrl && params.ctaLabel
            ? `<p style="margin:24px 0 0;">
          <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:11px 20px;border-radius:9999px;background-color:#1d5bff;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;">${escapeHtml(params.ctaLabel)}</a>
        </p>`
            : ""
        }
      </td>
    </tr>
    <tr>
      <td style="padding:18px 28px;background-color:#f8fafc;border-top:1px solid #f1f5f9;font-size:12px;line-height:1.55;color:#64748b;">
        ${params.footerHtml}
      </td>
    </tr>
  </table>
</body>
</html>`;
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
  readonly diff?: DeterministicDiffResult;
  readonly review?: AlertReview;
  readonly detectedAt?: string;
  readonly viewUrl: string;
  readonly sourceUrl: string;
  readonly unsubscribeUrl: string;
}): EmailMessage {
  const fr = params.locale === "fr";
  const subject = fr
    ? `[SilentDiff] Changement observé : ${params.companyName} (${params.documentTitle})`
    : `[SilentDiff] Observed change: ${params.companyName} (${params.documentTitle})`;
  const title = `${params.companyName} · ${params.documentTitle}`;
  const date = params.detectedAt
    ? (fr ? "Observé le " : "Observed on ") +
      displayDate(params.detectedAt, params.locale)
    : "";
  const impact = params.review?.potentialImpact;
  const estimate =
    impact && impact !== "unknown"
      ? (fr ? "Impact estimé par l’IA · " : "Estimated impact (AI) · ") +
        (fr
          ? { high: "Élevé", medium: "Modéré", low: "Faible" }
          : { high: "High", medium: "Moderate", low: "Low" })[impact]
      : "";
  const analysisLabel = params.review
    ? fr
      ? "Résumé par l’IA"
      : "AI summary"
    : fr
      ? "Changement observé"
      : "Observed change";
  const reviewLabel = fr ? "Point à vérifier" : "What to check";
  const review = params.review?.recommendedReview;
  const evidenceLabel = fr ? "Extraits du document" : "Document excerpts";
  const sourceLabel = fr ? "Page officielle" : "Official page";
  const ctaLabel = fr ? "Voir la comparaison complète" : "View full comparison";
  const disclaimer = fr
    ? "Suivi automatisé de pages publiques. Ne constitue pas un avis juridique."
    : "Automated public page monitoring. Not legal advice.";
  const unsubscribe = fr
    ? "Se désabonner des alertes"
    : "Unsubscribe from alerts";
  const excerpts = params.diff
    ? selectChangeExcerpts(params.diff, 3, 360).map((row) => {
        const added = row.kind === "added";
        const label = fr
          ? `${added ? "Ajout" : "Retrait"} · ligne ${row.number}`
          : `${added ? "Added" : "Removed"} · line ${row.number}`;
        return { label, added, text: row.text };
      })
    : [];
  const counts = params.diff
    ? `+${params.diff.addedCount} / −${params.diff.removedCount}`
    : "";
  const evidenceHeader = [evidenceLabel, counts].filter(Boolean).join("  ·  ");
  const text = [
    title,
    date,
    estimate,
    "\n" + analysisLabel,
    params.summary,
    ...(review ? ["\n" + reviewLabel, review] : []),
    ...(excerpts.length
      ? [
          "\n" + evidenceHeader,
          ...excerpts.map((row) => row.label + "\n" + row.text),
        ]
      : []),
    "\n" + ctaLabel,
    params.viewUrl,
    "\n" + sourceLabel,
    params.sourceUrl,
    "\n" + disclaimer,
    unsubscribe,
    params.unsubscribeUrl,
  ]
    .filter(Boolean)
    .join("\n");

  const headingStyle =
    "font-size:13px;font-weight:700;line-height:1.45;color:#334155;margin:20px 0 6px;";
  const bodyHtml = `
    ${date ? `<p style="margin:0 0 10px;font-size:13px;color:#475569;">${escapeHtml(date)}</p>` : ""}
    ${estimate ? `<span style="display:inline-block;padding:5px 10px;border-radius:6px;font-size:13px;font-weight:600;background:${impact === "high" ? "#fff1dc;color:#8a3b0c" : "#eef4ff;color:#194bb7"};">${escapeHtml(estimate)}</span>` : ""}
    <h2 style="${headingStyle}">${analysisLabel}</h2>
    <p style="margin:0;font-size:16px;line-height:1.55;color:#172538;overflow-wrap:anywhere;">${escapeHtml(params.summary)}</p>
    ${review ? `<div style="margin:16px 0 0;padding:13px 16px;background:#f0f5ff;border-left:3px solid #1d5bff;font-size:15px;line-height:1.5;color:#183563;overflow-wrap:anywhere;"><strong>${reviewLabel}</strong><br/>${escapeHtml(review)}</div>` : ""}
    ${excerpts.length ? `<h2 style="${headingStyle}">${escapeHtml(evidenceHeader)}</h2>` : ""}
    ${excerpts
      .map(
        ({
          label,
          added,
          text,
        }) => `<div style="padding:12px 14px;margin:8px 0;border-radius:8px;background:${added ? "#eefaf4" : "#fff2f1"};color:${added ? "#105739" : "#892134"};font-size:14px;line-height:1.5;overflow-wrap:anywhere;">
      <strong style="font-size:12px;">${label}</strong><br/><span dir="auto">${escapeHtml(text)}</span>
    </div>`,
      )
      .join("")}
    <p style="font-size:13px;line-height:1.5;margin:16px 0 0;color:#475569;">
      ${sourceLabel} · <a href="${escapeHtml(params.sourceUrl)}" style="color:#1749c2;word-break:break-all;">${escapeHtml(params.sourceUrl)}</a>
    </p>`;

  const html = renderEmailShell({
    locale: params.locale,
    preheader: params.summary.slice(0, 110),
    title,
    bodyHtml,
    ctaLabel,
    ctaUrl: params.viewUrl,
    footerHtml: `${disclaimer} · <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#475569;">${unsubscribe}</a>`,
  });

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
 * Builds accessible bilingual (EN/FR) email-verification message (HTML + plaintext).
 */
export function renderVerificationEmail(params: {
  readonly notificationKey: string;
  readonly to: string;
  readonly locale: Locale;
  readonly verifyUrl: string;
}): EmailMessage {
  const isFr = params.locale === "fr";
  const subject = isFr
    ? "[SilentDiff] Confirmez votre adresse email"
    : "[SilentDiff] Confirm your email address";

  const text = isFr
    ? [
        "Confirmez votre adresse email pour activer vos alertes SilentDiff.",
        "",
        `Confirmer mon email : ${params.verifyUrl}`,
        "",
        "Ce lien expire dans 24 heures.",
      ].join("\n")
    : [
        "Confirm your email address to activate your SilentDiff alerts.",
        "",
        `Confirm email: ${params.verifyUrl}`,
        "",
        "This link expires in 24 hours.",
      ].join("\n");

  const bodyHtml = `<p style="margin:0;font-size:15px;line-height:1.6;color:#334155;">${
    isFr
      ? "Cliquez ci-dessous pour confirmer votre adresse email et recevoir vos alertes SilentDiff. Ce lien à usage unique est valable 24 heures."
      : "Click below to confirm your email address and receive your SilentDiff alerts. This single-use link is valid for 24 hours."
  }</p>`;

  const footerHtml = isFr
    ? "Vous n'avez pas créé de compte SilentDiff ? Ignorez simplement cet email."
    : "Did not create a SilentDiff account? You can safely ignore this email.";

  const html = renderEmailShell({
    locale: params.locale,
    preheader: isFr
      ? "Confirmez votre email SilentDiff (valable 24 h)."
      : "Confirm your SilentDiff email (valid 24h).",
    title: isFr
      ? "Confirmez votre adresse email"
      : "Confirm your email address",
    bodyHtml,
    ctaLabel: isFr ? "Confirmer mon email" : "Confirm my email",
    ctaUrl: params.verifyUrl,
    footerHtml,
  });

  return {
    notificationKey: params.notificationKey,
    to: params.to,
    locale: params.locale,
    subject,
    html,
    text,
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
}): EmailMessage {
  const isFr = params.locale === "fr";
  const subject = isFr
    ? "[SilentDiff] Réinitialisation du mot de passe"
    : "[SilentDiff] Reset your password";

  const text = isFr
    ? [
        "Vous avez demandé un nouveau mot de passe pour votre compte SilentDiff.",
        "",
        `Choisir un nouveau mot de passe : ${params.resetUrl}`,
        "",
        `Lien à usage unique valable ${params.expiresMinutes} minutes.`,
        "Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.",
      ].join("\n")
    : [
        "You requested a new password for your SilentDiff account.",
        "",
        `Set a new password: ${params.resetUrl}`,
        "",
        `Single-use link valid for ${params.expiresMinutes} minutes.`,
        "If you did not request this, ignore this email.",
      ].join("\n");

  const bodyHtml = `<p style="margin:0;font-size:15px;line-height:1.6;color:#334155;">${
    isFr
      ? `Cliquez ci-dessous pour définir un nouveau mot de passe. Ce lien à usage unique expire dans ${params.expiresMinutes} minutes.`
      : `Click below to set a new password. This single-use link expires in ${params.expiresMinutes} minutes.`
  }</p>`;

  const footerHtml = isFr
    ? "Si vous n'avez pas demandé cette réinitialisation, votre mot de passe actuel reste inchangé."
    : "If you did not request this reset, your current password remains unchanged.";

  const html = renderEmailShell({
    locale: params.locale,
    preheader: isFr
      ? `Lien de réinitialisation SilentDiff (${params.expiresMinutes} min).`
      : `SilentDiff password reset link (${params.expiresMinutes} min).`,
    title: isFr ? "Réinitialiser votre mot de passe" : "Reset your password",
    bodyHtml,
    ctaLabel: isFr ? "Choisir un nouveau mot de passe" : "Set new password",
    ctaUrl: params.resetUrl,
    footerHtml,
  });

  return {
    notificationKey: params.notificationKey,
    to: params.to,
    locale: params.locale,
    subject,
    html,
    text,
  };
}

export function renderMonitoringEmail(
  params: {
    notificationKey: string;
    to: string;
    locale: Locale;
    workspaceUrl: string;
  } & (
    | { kind: "test" }
    | { kind: "failure"; hostname: string; unsubscribeUrl: string }
  ),
): EmailMessage {
  const fr = params.locale === "fr";
  const test = params.kind === "test";
  const subject = test
    ? fr
      ? "SilentDiff · Test de réception"
      : "SilentDiff · Email test"
    : fr
      ? "SilentDiff · Vérification impossible"
      : "SilentDiff · Unable to check a page";
  const body = test
    ? fr
      ? "Vous avez demandé ce test depuis votre profil. Il ne signale aucun changement et ne modifie pas vos préférences."
      : "You requested this test from your profile. It reports no document change and leaves your preferences untouched."
    : fr
      ? `Nous n’avons pas réussi à lire une page de ${params.hostname} après plusieurs tentatives. Nous gardons la dernière version fiable et réessaierons automatiquement. Vérifiez dans vos suivis que l’adresse est toujours la bonne.`
      : `We couldn't read a page on ${params.hostname} after several attempts. We kept the last reliable copy and will retry automatically. Open your watches to check that the address is still correct.`;
  const footer = fr ? "Se désabonner des alertes" : "Unsubscribe from alerts";
  const unsubscribeUrl = test ? undefined : params.unsubscribeUrl;
  return {
    notificationKey: params.notificationKey,
    to: params.to,
    locale: params.locale,
    subject,
    unsubscribeUrl,
    text: [
      subject,
      body,
      params.workspaceUrl,
      ...(unsubscribeUrl ? [footer, unsubscribeUrl] : []),
    ].join("\n\n"),
    html: renderEmailShell({
      locale: params.locale,
      title: subject,
      preheader: body,
      bodyHtml: `<p>${escapeHtml(body)}</p>`,
      ctaLabel: test
        ? fr
          ? "Mon profil"
          : "My profile"
        : fr
          ? "Voir mes suivis"
          : "View my watches",
      ctaUrl: params.workspaceUrl,
      footerHtml: unsubscribeUrl
        ? `<a href="${escapeHtml(unsubscribeUrl)}">${footer}</a>`
        : "SilentDiff",
    }),
  };
}

export function renderDeletionCode(params: {
  notificationKey: string;
  to: string;
  locale: Locale;
  code: string;
}): EmailMessage {
  const { to, notificationKey, locale, code } = params;
  const fr = locale === "fr";
  const title = fr
    ? "Confirmer la suppression de votre compte"
    : "Confirm account deletion";
  const instructions = fr
    ? `Saisissez ce code dans le profil SilentDiff où vous avez fait la demande. Il expire dans ${DELETION_CODE_MINUTES} minutes. La suppression efface définitivement votre compte, vos suivis et votre accès aux comparaisons.`
    : `Enter the code in the SilentDiff profile where you made this request. It expires in ${DELETION_CODE_MINUTES} minutes. Deletion permanently removes your account, watches and access to comparisons.`;
  const warning = fr
    ? "Ne communiquez ce code à personne. Si vous n’êtes pas à l’origine de cette demande, ne saisissez pas le code et sécurisez votre compte."
    : "Never share this code. If you did not make this request, do not enter it and secure your account.";
  return {
    to,
    notificationKey,
    locale,
    subject: `[SilentDiff] ${title}`,
    text: [instructions, code, warning].join("\n\n"),
    html: renderEmailShell({
      locale,
      title,
      preheader: instructions,
      bodyHtml: `<p>${escapeHtml(instructions)}</p><p style="font: bold 18px monospace;overflow-wrap:anywhere">${escapeHtml(code)}</p>`,
      footerHtml: escapeHtml(warning),
    }),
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

export type EmailProviderConfig = Pick<
  AppConfig,
  "emailProvider" | "resendApiKey" | "emailFrom" | "nodeEnv" | "demoMode"
>;

export function createEmailProvider(
  options: EmailProviderConfig,
): EmailProvider {
  switch (options.emailProvider) {
    case "resend":
      if (!options.resendApiKey?.trim()) {
        throw new ConfigError(
          "RESEND_API_KEY is required when EMAIL_PROVIDER=resend.",
        );
      }
      return new ResendEmailProvider({
        apiKey: options.resendApiKey,
        from: options.emailFrom,
      });
    case "local":
      if (options.nodeEnv === "production" && !options.demoMode) {
        throw new ConfigError("Configure Resend for production delivery.");
      }
      return getSharedLocalEmailProvider();
  }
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
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": message.notificationKey,
      },
      body: JSON.stringify({
        from: this.options.from.includes("<")
          ? this.options.from
          : `SilentDiff <${this.options.from}>`,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        headers: message.unsubscribeUrl
          ? {
              "List-Unsubscribe": `<${message.unsubscribeUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            }
          : undefined,
      }),
    });

    if (!res.ok) {
      throw new Error(`Resend API failed with HTTP ${res.status}.`);
    }
    const body = z.object({ id: z.string().min(1) }).parse(await res.json());
    return {
      provider: "resend",
      providerMessageId: body.id,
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
  }): Promise<{
    readonly dispatched: boolean;
    readonly result?: EmailSendResult;
  }> {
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

export function renderWeeklyTip(
  params: Pick<EmailMessage, "notificationKey" | "locale" | "to"> & {
    title: string;
    body: string;
    unsubscribeUrl: string;
  },
): EmailMessage {
  const { locale, notificationKey, to, unsubscribeUrl, body } = params;
  const fr = locale === "fr";
  const subject = fr
    ? "SilentDiff · Le conseil de la semaine"
    : "SilentDiff · Your weekly tip";
  const footer = fr
    ? "Se désabonner des conseils hebdomadaires"
    : "Unsubscribe from weekly tips";
  return {
    locale,
    notificationKey,
    to,
    unsubscribeUrl,
    subject,
    text: [subject, params.title, body, footer, unsubscribeUrl].join("\n\n"),
    html: renderEmailShell({
      locale,
      title: params.title,
      preheader: body,
      bodyHtml: `<p>${escapeHtml(body)}</p>`,
      footerHtml: `<a href="${escapeHtml(unsubscribeUrl)}">${footer}</a>`,
    }),
  };
}

// Preview only. This renderer has no recipient, delivery or subscription side effects.
export function cameroonAnnouncementPreview(locale: Locale, origin: string) {
  const fr = locale === "fr";
  const root = new URL("/" + locale + "/", origin);
  if (root.protocol !== "https:") throw new Error("HTTPS required");
  const guide = escapeHtml(new URL("before-you-agree/compare", root).href);
  const subject = fr
    ? "Au Cameroun, vos services du quotidien passent sous suivi gratuit"
    : "Free monitoring for everyday services in Cameroon";
  const intro = fr
    ? "Si votre solde Orange Money a baissé sans que votre Mastercard soit créditée, gardez le SMS et la référence de la recharge. Notre guide vous indique qui contacter et quoi demander."
    : "If your Orange Money balance dropped but your Mastercard was never credited, keep the text message and transaction reference. Our guide explains who to contact and what to ask for.";
  const link = fr
    ? "Consulter le guide et le modèle de réclamation"
    : "Read the guide and see a sample complaint";
  const monitoring = fr
    ? "SilentDiff suit gratuitement une sélection de pages d’Orange, Orange Money, MTN, MoMo et CAMTEL. Retrouvez les passages modifiés dans <strong>Mes suivis</strong>, sans utiliser votre quota personnel."
    : "SilentDiff monitors selected Orange, Orange Money, MTN, MoMo and CAMTEL pages for free. Read changed passages in <strong>My Watched Pages</strong> without using your personal quota.";
  const profile = fr
    ? "Si la sélection n’apparaît pas, choisissez <strong>Cameroun</strong> dans votre profil."
    : "If the selection is missing, choose <strong>Cameroon</strong> in your profile.";
  const privacy = fr
    ? "Nous suivons uniquement les pages publiques des opérateurs. Nous n’avons accès ni à vos soldes ni à vos transactions. Ne communiquez jamais votre code secret."
    : "We only track public provider pages. We cannot see your balances or transactions. Never share your PIN.";
  return {
    subject,
    html: renderEmailShell({
      locale,
      preheader: intro,
      title: fr
        ? "Une recharge débitée, une carte toujours vide ?"
        : "Charged for a top-up that never arrived?",
      bodyHtml: `<div style="font-size:15px;line-height:1.6;color:#334155"><p style="margin:0 0 12px">${intro}</p>
<a style="color:#144fe0;font-weight:600" href="${guide}">${link} →</a>
<div style="margin:26px 0 0;padding:18px 20px;background:#eff5ff;border-radius:12px">
<strong style="font-size:12px;letter-spacing:1px;color:#174bc2">${fr ? "CAMEROUN · SUIVI GRATUIT" : "CAMEROON · FREE MONITORING"}</strong>
<p style="margin:8px 0 12px">${monitoring}</p><p style="margin:0">${profile}</p></div></div>`,
      ctaLabel: fr ? "Ouvrir mes suivis" : "View my watches",
      ctaUrl: new URL("app", root).href,
      footerHtml: privacy,
    }),
  };
}

export function regionalMessage(input: {
  notificationKey: string;
  to: string;
  locale: Locale;
  name: string;
  summary: string;
  viewUrl: string;
  unsubscribeUrl: string;
}): EmailMessage {
  const {
    notificationKey,
    to,
    locale,
    name,
    summary,
    viewUrl,
    unsubscribeUrl,
  } = input;
  const fr = locale === "fr";
  const subject =
    name +
    (fr
      ? " · Changement vérifié au Cameroun"
      : " · Reviewed change in Cameroon");
  const label = fr ? "Consulter le document" : "Check the document";
  const stop = fr
    ? "Désactiver toutes les alertes par e-mail"
    : "Turn off all email alerts";
  return {
    notificationKey,
    to,
    locale,
    subject,
    unsubscribeUrl,
    text: [subject, summary, viewUrl, stop, unsubscribeUrl].join("\n\n"),
    html: renderEmailShell({
      locale,
      title: subject,
      preheader: summary,
      bodyHtml: "<p>" + escapeHtml(summary) + "</p>",
      ctaLabel: label,
      ctaUrl: viewUrl,
      footerHtml: `<a href="${escapeHtml(unsubscribeUrl)}">${stop}</a>`,
    }),
  };
}
