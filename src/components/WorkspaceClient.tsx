"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { ApiError, requestApi, problemMessage } from "@/components/api";
import type { ChangeSummary } from "@/db/changes";
import { renewalDate, type SubscriptionAction } from "@/domain/subscription";
import { categoryName, statusName, displayDate } from "@/i18n/workspace";
import type { LiveSubscription } from "@/application/runtime-state";
import type { UserProfile } from "@/application/user-auth-store";
import { GoogleButton } from "@/components/GoogleButton";
import { InstallApp } from "@/components/InstallApp";
import { readingEntry } from "@/i18n/before-you-agree-entry";
import { DeleteAccount } from "@/components/DeleteAccount";
import { LegalLinks } from "@/components/LegalLinks";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { RadarLogo } from "@/components/RadarLogo";
import { CheckSchedule } from "@/components/CheckSchedule";
import { CompanyLogo } from "@/components/CompanyLogo";
import { pendingLink, savePendingLink } from "@/components/pending-link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { RadarDiscovery } from "@/components/RadarDiscovery";
import {
  cataloguePath,
  directPath,
  DOCUMENT_CATEGORIES,
  discoveryCategories,
  documentLink,
} from "@/domain/discovery";
import { MESSAGES, type Locale } from "@/i18n/messages";
import { ReadingVisit } from "@/components/ReadingVisit";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";

type TabKey =
  "before-you-agree" | "watched" | "follow" | "changes" | "guide" | "profile";

export function WorkspaceClient(props: {
  locale: Locale;
  initialProfile: UserProfile;
  initialSubscriptions: readonly LiveSubscription[];
  initialKillSwitch: boolean;
  defaultWindowDays: number;
  renderedAt: string;
  initialChanges: readonly ChangeSummary[];
  readingEnabled: boolean;
  initialTab: "before-you-agree" | "watched" | "profile" | "changes";
  googleEnabled: boolean;
  demo: boolean;
  verification?: "queued" | "unavailable";
  initialNotice?: string | null;
  initialError?: string | null;
}) {
  const isFr = props.locale === "fr";
  const [tab, setTab] = useState<TabKey>(props.initialTab);
  const {
    initialProfile: profile,
    initialSubscriptions: subs,
    initialKillSwitch: killSwitch,
    initialChanges: changes,
  } = props;
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [hasPendingLink, setHasPendingLink] = useState(false);
  useEffect(() => {
    setHasPendingLink(Boolean(pendingLink()));
  }, []);
  const [feedback, setFeedback] = useState<string | null>(
    props.initialNotice ?? null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(
    props.initialError ?? null,
  );
  const [posting, setPosting] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState<string>("all");

  // Untouched preferences follow the server, including opt-outs from another tab.
  const [displayNameInput, setDisplayNameInput] = useState<string>();
  const [alertLang, setAlertLang] = useState<"en" | "fr">();
  const [emailAlerts, setEmailAlerts] = useState<boolean>();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const busy = posting || refreshing;
  const needsVerification = !props.demo && !profile.emailVerifiedAt;
  const blocked = busy || killSwitch || needsVerification;
  const date = (value: string) => displayDate(value, props.locale);
  const renewal = (sub: LiveSubscription) =>
    date(
      renewalDate(
        sub.expiresAt,
        props.defaultWindowDays,
        new Date(props.renderedAt),
      ).toISOString(),
    );
  const subscriptionResponse = z.object({
    subscription: z.object({ id: z.string(), expiresAt: z.string() }),
  });
  const [delivery, setDelivery] = useState<
    "queued" | "sent" | "unavailable" | undefined
  >(props.verification);

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setPosting(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await action();
      startTransition(() => router.refresh());
    } catch (error) {
      setErrorMsg(problemMessage(error, props.locale));
    } finally {
      setPosting(false);
      setCheckingId(null);
    }
  }

  function resendVerification() {
    return perform(async () => {
      const response = await requestApi(
        `/api/auth/resend-verification?locale=${props.locale}`,
        z.union([
          z.object({ verified: z.literal(true) }),
          z.object({ delivery: z.enum(["sent", "queued"]) }),
        ]),
        "POST",
      );
      if ("delivery" in response) setDelivery(response.delivery);
      else
        setFeedback(
          isFr ? "Votre adresse est confirmée." : "Your email is verified.",
        );
    });
  }

  function checkNow(id: string) {
    return perform(async () => {
      setCheckingId(id);
      const result = await requestApi(
        "/api/app/subscriptions/check",
        z.object({
          ok: z.literal(true),
          simulated: z.boolean().optional(),
          status: z.enum([
            "change_detected",
            "initialized_baseline",
            "no_change",
          ]),
        }),
        "POST",
        { id },
      );
      if (result.simulated) {
        setFeedback(
          isFr
            ? "Vérification simulée. Aucune page externe n’a été consultée."
            : "Simulated check. No external page was fetched.",
        );
      } else if (result.status === "change_detected") {
        setFeedback(
          isFr
            ? "Une nouvelle version est disponible."
            : "A new version is available.",
        );
        setTab("changes");
      } else {
        setSelectedSubId(id);
        setFeedback(
          result.status === "initialized_baseline"
            ? isFr
              ? "Première version enregistrée."
              : "First version saved."
            : isFr
              ? "Aucun changement depuis la dernière vérification."
              : "No changes since the last check.",
        );
      }
    });
  }

  function mutateSub(id: string, action: SubscriptionAction) {
    return perform(async () => {
      const { subscription } = await requestApi(
        "/api/app/subscriptions",
        subscriptionResponse,
        "PATCH",
        { id, action },
      );
      if (action === "cancel") {
        if (selectedSubId === id) setSelectedSubId(null);
        setFeedback(
          isFr
            ? "Suivi supprimé de votre liste."
            : "Removed from your watched list.",
        );
      } else if (action === "renew") {
        setFeedback(
          isFr
            ? `Suivi renouvelé jusqu’au ${date(subscription.expiresAt)}.`
            : `Monitoring renewed until ${date(subscription.expiresAt)}.`,
        );
      } else {
        setFeedback(
          isFr ? "Statut du suivi mis à jour." : "Monitor status updated.",
        );
      }
    });
  }

  function enableAlerts() {
    return perform(async () => {
      await requestApi(
        "/api/app/profile",
        z.object({
          profile: z.object({ emailAlertsEnabled: z.literal(true) }),
        }),
        "PATCH",
        { emailAlertsEnabled: true },
      );
      setEmailAlerts(undefined);
      setFeedback(
        isFr
          ? "Alertes activées pour les changements et les échecs répétés de vos suivis actifs."
          : "You’ll get emails about changes and repeated failures on active watches.",
      );
    });
  }

  function testAlert() {
    return perform(async () => {
      const result = await requestApi(
        "/api/app/profile/test-alert",
        z.object({ delivery: z.enum(["accepted", "local"]) }),
        "POST",
        {},
      );
      setFeedback(
        result.delivery === "local"
          ? isFr
            ? "Test enregistré dans la boîte locale. Aucun envoi externe."
            : "Test saved to the local inbox. No external email was sent."
          : isFr
            ? "Le service d’envoi a accepté le message de test. Vérifiez votre boîte de réception et vos indésirables."
            : "The email provider accepted your test. Check your inbox and spam folder.",
      );
    });
  }

  function saveProfile() {
    return perform(async () => {
      if (newPassword && (newPassword.length < 8 || newPassword.length > 128))
        throw new ApiError("PASSWORD_TOO_SHORT");
      await requestApi(
        "/api/app/profile",
        z.object({ profile: z.object({ id: z.string() }) }),
        "PATCH",
        {
          ...(displayNameInput !== undefined &&
          displayNameInput.trim() !== profile.displayName
            ? { displayName: displayNameInput }
            : {}),
          ...(alertLang && alertLang !== profile.alertLanguage
            ? { alertLanguage: alertLang }
            : {}),
          ...(emailAlerts !== undefined &&
          emailAlerts !== profile.emailAlertsEnabled
            ? { emailAlertsEnabled: emailAlerts }
            : {}),
          ...(newPassword ? { currentPassword, newPassword } : {}),
        },
      );
      setDisplayNameInput(undefined);
      setAlertLang(undefined);
      setEmailAlerts(undefined);
      setCurrentPassword("");
      setNewPassword("");
      setFeedback(
        isFr
          ? "Profil et préférences enregistrés."
          : "Profile and preferences saved.",
      );
    });
  }

  const navItems: { key: TabKey; label: string }[] = [
    { key: "watched", label: isFr ? "Mes suivis" : "My Watched Pages" },
    {
      key: "follow",
      label: isFr ? "+ Suivre une entreprise" : "+ Follow a company",
    },
    {
      key: "changes",
      label: isFr ? "Changements détectés" : "Detected Changes",
    },
    ...(props.readingEnabled
      ? [
          {
            key: "before-you-agree" as const,
            label: MESSAGES[props.locale].nav.beforeYouAgree,
          },
        ]
      : []),
    { key: "guide", label: isFr ? "Guide rapide" : "Quick Guide" },
    {
      key: "profile",
      label: isFr ? "Profil & Paramètres" : "Profile & Settings",
    },
  ];

  useEffect(() => {
    const active = navItems.find((i) => i.key === tab);
    if (active) {
      const cleanLabel = active.label.replace(/^\+\s*/, "");
      document.title = `${cleanLabel} | SilentDiff`;
    }
  }, [tab, isFr]);

  const selectedSub = subs.find((s) => s.id === selectedSubId) ?? null;
  const homepage =
    selectedSub &&
    !documentLink(selectedSub.sourceUrl) &&
    URL.canParse(selectedSub.sourceUrl)
      ? new URL(selectedSub.sourceUrl).hostname
      : null;

  return (
    <div className="app-shell" lang={props.locale}>
      <aside className="app-sidebar" aria-label="Workspace navigation">
        <Link
          href={`/${props.locale}`}
          className="brand"
          style={{ padding: "0 8px" }}
        >
          <RadarLogo />
          <span>SilentDiff</span>
        </Link>

        <ResponsiveNavigation locale={props.locale}>
          <nav className="app-nav">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key);
                  setFeedback(null);
                  setErrorMsg(null);
                }}
                aria-current={tab === item.key ? "page" : undefined}
                style={{
                  textAlign: "left",
                  border: 0,
                  background:
                    tab === item.key ? "var(--accent-soft)" : "transparent",
                  color:
                    tab === item.key
                      ? "var(--accent-text)"
                      : "var(--text-secondary)",
                  fontWeight: tab === item.key ? 600 : 500,
                  padding: "9px 12px",
                  borderRadius: 10,
                  cursor: "pointer",
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div
            style={{
              marginTop: "auto",
              paddingTop: 14,
              borderTop: "1px solid var(--border-hairline)",
              fontSize: "0.8125rem",
              color: "var(--text-muted)",
            }}
          >
            <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
              {profile.displayName}
            </div>
            <div style={{ marginBottom: 10 }}>{profile.email}</div>
            <form
              method="post"
              action="/api/auth/logout"
              onSubmit={() => savePendingLink(null)}
            >
              <input type="hidden" name="locale" value={props.locale} />
              <button
                type="submit"
                className="btn-pill btn-outline"
                style={{ padding: "5px 12px", fontSize: "0.75rem" }}
              >
                {isFr ? "Déconnexion" : "Sign out"}
              </button>
            </form>
          </div>
        </ResponsiveNavigation>
      </aside>

      <div>
        <header className="app-topbar">
          <strong>{navItems.find((i) => i.key === tab)?.label}</strong>
          <div
            className="workspace-topbar-actions"
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <ThemeToggle locale={props.locale} />
            <button
              type="button"
              onClick={() => {
                setTab("follow");
                setFeedback(null);
                setErrorMsg(null);
              }}
              className="btn-pill btn-accent"
              style={{ padding: "7px 14px", fontSize: "0.8125rem" }}
            >
              {isFr ? "+ Suivre une entreprise" : "+ Follow a company"}
            </button>
          </div>
        </header>

        <main className="app-content">
          {props.demo && (
            <p className="notice-inline">
              {isFr
                ? "Démo locale. Les suivis restent en mémoire, sans consultation externe ni envoi d’e-mail."
                : "Local demo. Monitors are held in memory. No external checks or emails are sent."}
            </p>
          )}
          {needsVerification && (
            <div className="notice-inline" style={{ marginBottom: 18 }}>
              <p role="status">
                {isFr
                  ? "Confirmez votre adresse e-mail pour activer les suivis et recevoir les alertes."
                  : "Verify your email to start monitoring and receive alerts."}{" "}
                {delivery === "queued"
                  ? isFr
                    ? "Envoi différé. Une nouvelle tentative est prévue."
                    : "Delivery is delayed. We will retry."
                  : delivery === "unavailable"
                    ? problemMessage("unavailable", props.locale)
                    : delivery === "sent"
                      ? isFr
                        ? "Lien envoyé. Consultez votre boîte de réception."
                        : "Link sent. Check your inbox."
                      : null}
              </p>
              <button
                className="btn-pill btn-outline"
                type="button"
                disabled={busy}
                onClick={resendVerification}
              >
                {isFr
                  ? "Renvoyer le lien de confirmation"
                  : "Resend verification link"}
              </button>
            </div>
          )}
          {hasPendingLink && !needsVerification && (
            <div className="notice-inline" style={{ marginBottom: 18 }}>
              <Link href={directPath(props.locale)}>
                {isFr
                  ? "Reprendre l’ajout de la page à suivre"
                  : "Continue adding your page"}
              </Link>{" "}
              <button
                type="button"
                className="btn-pill btn-outline"
                onClick={() => {
                  savePendingLink(null);
                  setHasPendingLink(false);
                }}
              >
                {isFr ? "Annuler" : "Discard"}
              </button>
            </div>
          )}
          {killSwitch && (
            <div className="notice-inline is-err" style={{ marginBottom: 18 }}>
              {isFr
                ? "L’administrateur a suspendu les vérifications et l’activation de nouveaux suivis."
                : "The administrator has paused checks and new monitor activations."}
            </div>
          )}
          {!props.demo &&
            !needsVerification &&
            !profile.emailAlertsEnabled &&
            tab !== "profile" &&
            tab !== "before-you-agree" && (
              <div className="notice-inline email-consent">
                {isFr
                  ? "Vos alertes par e-mail sont désactivées. Vous verrez les changements dans cet espace. La première lecture sert de référence. Les e-mails signalent les changements et les échecs répétés."
                  : "Email alerts are off. You can see changes here. The first check sets a baseline. Emails report changes and repeated check failures."}
                <button
                  type="button"
                  className="btn-pill btn-outline"
                  disabled={busy}
                  onClick={enableAlerts}
                >
                  {isFr
                    ? "Activer les alertes par e-mail"
                    : "Enable email alerts"}
                </button>
              </div>
            )}
          {feedback && (
            <div
              role="status"
              className="notice-inline"
              style={{ marginBottom: 18 }}
            >
              {feedback}
            </div>
          )}
          {errorMsg && (
            <div
              role="alert"
              className="notice-inline is-err"
              style={{ marginBottom: 18 }}
            >
              {errorMsg}
            </div>
          )}

          {props.readingEnabled && tab === "before-you-agree" && (
            <section className="workspace-reading">
              <ReadingVisit />
              <h1>
                {isFr
                  ? "Que voulez-vous savoir avant d’accepter ?"
                  : "What would you like to know before you agree?"}
              </h1>
              <p>
                {isFr
                  ? "Cherchez un service ou collez un lien public. Vous pourrez choisir les documents et poser votre question sans activer de suivi."
                  : "Find a service or paste a public link. Choose the documents and ask your question without starting a watch."}
              </p>
              <form
                role="search"
                method="get"
                action={`/${props.locale}/before-you-agree`}
              >
                <label htmlFor="workspace-reading">
                  {beforeYouAgreeCopy(props.locale).searchLabel}
                </label>
                <input
                  className="domain-input"
                  id="workspace-reading"
                  required
                  name="q"
                  placeholder="Salesforce, WhatsApp, https://…"
                  autoComplete="off"
                />
                <button type="submit" className="btn-pill btn-accent">
                  {beforeYouAgreeCopy(props.locale).searchSubmit}
                </button>
              </form>
              <Link href={`/${props.locale}/before-you-agree/salesforce`}>
                {readingEntry[props.locale].merchant} →
              </Link>
              <Link href={`/${props.locale}/before-you-agree/whatsapp.com`}>
                {isFr
                  ? "Que fait WhatsApp de mes discussions ?"
                  : "What does WhatsApp do with my chats?"}{" "}
                →
              </Link>
            </section>
          )}
          {tab === "watched" && (
            <div className="step-anim">
              <div className="kpi-strip">
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isFr ? "Pages suivies" : "Watched pages"}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: "1.5rem", fontWeight: 700 }}
                  >
                    {subs.length}
                  </div>
                </div>
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isFr ? "Actives" : "Active"}
                  </div>
                  <div
                    className="mono"
                    style={{
                      fontSize: "1.5rem",
                      fontWeight: 700,
                      color: "var(--accent-text)",
                    }}
                  >
                    {
                      subs.filter(
                        (s) =>
                          !killSwitch &&
                          (s.status === "active" || s.status === "expiring") &&
                          s.monitoringStatus !== "paused",
                      ).length
                    }
                  </div>
                </div>
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isFr ? "En pause" : "Paused"}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: "1.5rem", fontWeight: 700 }}
                  >
                    {
                      subs.filter(
                        (s) =>
                          killSwitch ||
                          s.status === "paused" ||
                          s.monitoringStatus === "paused",
                      ).length
                    }
                  </div>
                </div>
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isFr ? "Alertes email" : "Email alerts"}
                  </div>
                  <div style={{ fontSize: "1rem", fontWeight: 700 }}>
                    {props.demo
                      ? isFr
                        ? "Simulation"
                        : "Simulated"
                      : needsVerification
                        ? isFr
                          ? "À confirmer"
                          : "Unverified"
                        : profile.emailAlertsEnabled
                          ? isFr
                            ? "Activées"
                            : "Enabled"
                          : isFr
                            ? "Désactivées"
                            : "Paused"}
                  </div>
                </div>
              </div>

              {subs.length === 0 ? (
                <div
                  style={{
                    background: "var(--bg-surface)",
                    border: "1px dashed var(--border-strong)",
                    borderRadius: 16,
                    padding: "36px 28px",
                    textAlign: "center",
                  }}
                >
                  <h2 style={{ margin: "0 0 8px", fontSize: "1.25rem" }}>
                    {isFr
                      ? "Vous ne suivez encore aucune entreprise"
                      : "You are not following any companies yet"}
                  </h2>
                  <p
                    style={{
                      margin: "0 auto 20px",
                      maxWidth: 480,
                      color: "var(--text-secondary)",
                      fontSize: "0.9375rem",
                    }}
                  >
                    {isFr
                      ? "Entrez le domaine d’une entreprise pour retrouver ses CGU, sa politique de confidentialité ou ses tarifs. Vous pourrez choisir les pages à suivre."
                      : "Enter a company’s domain to find its terms, privacy policy or pricing. You can choose which pages to monitor."}
                  </p>
                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      justifyContent: "center",
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setTab("follow")}
                      className="btn-pill btn-accent"
                    >
                      {isFr
                        ? "+ Suivre ma première entreprise"
                        : "+ Follow my first company"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab("guide")}
                      className="btn-pill btn-outline"
                    >
                      {isFr ? "Voir le guide rapide" : "Read quick guide"}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      flexWrap: "wrap",
                      marginBottom: 12,
                    }}
                  >
                    <h2 style={{ fontSize: "1.125rem", margin: 0 }}>
                      {isFr
                        ? "Entreprises et pages que vous suivez"
                        : "Companies & pages you follow"}
                    </h2>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        flex: "1 1 260px",
                        justifyContent: "flex-end",
                      }}
                    >
                      <input
                        type="search"
                        aria-label={
                          isFr
                            ? "Filtrer par nom ou URL"
                            : "Filter by name or URL"
                        }
                        value={filterQuery}
                        onChange={(e) => setFilterQuery(e.target.value)}
                        placeholder={
                          isFr
                            ? "Filtrer par nom ou URL..."
                            : "Filter by name or URL..."
                        }
                        className="domain-input"
                        style={{
                          maxWidth: 220,
                          padding: "7px 12px",
                          fontSize: "0.8125rem",
                        }}
                      />
                      <select
                        aria-label={
                          isFr ? "Filtrer par catégorie" : "Filter by category"
                        }
                        value={filterCategory}
                        onChange={(e) => setFilterCategory(e.target.value)}
                        className="domain-input"
                        style={{
                          maxWidth: 150,
                          padding: "7px 10px",
                          fontSize: "0.8125rem",
                        }}
                      >
                        <option value="all">
                          {isFr ? "Toutes catégories" : "All categories"}
                        </option>
                        {DOCUMENT_CATEGORIES.map((value) => (
                          <option key={value} value={value}>
                            {categoryName(value, props.locale)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div style={{ borderTop: "1px solid var(--border-default)" }}>
                    {subs
                      .filter((s) => {
                        const q = filterQuery.trim().toLowerCase();
                        const matchQ =
                          !q ||
                          s.companyName.toLowerCase().includes(q) ||
                          s.documentTitle.toLowerCase().includes(q) ||
                          s.sourceUrl.toLowerCase().includes(q);
                        const matchCat =
                          filterCategory === "all" ||
                          s.category === filterCategory;
                        return matchQ && matchCat;
                      })
                      .map((s) => (
                        <div
                          key={s.id}
                          style={{
                            padding: "16px 0",
                            borderBottom: "1px solid var(--border-hairline)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 12,
                            flexWrap: "wrap",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 12,
                            }}
                          >
                            <CompanyLogo icon={s} name={s.companyName} />
                            <div className="watch-info">
                              <strong>
                                {s.companyName} · {s.documentTitle}
                              </strong>{" "}
                              <span className="badge badge-blue">
                                {categoryName(s.category, props.locale)}
                              </span>{" "}
                              <span
                                className={`badge ${s.status === "active" ? "badge-ok" : "badge-warn"}`}
                              >
                                {statusName(s.status, props.locale)}
                              </span>
                              {s.monitoringStatus === "paused" &&
                              s.status !== "paused" ? (
                                <span className="badge badge-warn">
                                  {isFr
                                    ? "Veille en pause"
                                    : "Monitoring paused"}
                                </span>
                              ) : null}
                              <div
                                className="mono"
                                style={{
                                  fontSize: "0.75rem",
                                  color: "var(--text-muted)",
                                  marginTop: 2,
                                }}
                              >
                                {s.sourceUrl} · {isFr ? "Fin" : "Ends"}{" "}
                                {date(s.expiresAt)}
                                {!props.demo && (
                                  <CheckSchedule
                                    watch={s}
                                    locale={props.locale}
                                    renderedAt={props.renderedAt}
                                    disabled={killSwitch || needsVerification}
                                  />
                                )}
                              </div>
                            </div>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              gap: 8,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              disabled={
                                blocked ||
                                s.monitoringStatus === "paused" ||
                                !["active", "expiring"].includes(s.status)
                              }
                              onClick={() => checkNow(s.id)}
                              className="btn-pill btn-outline"
                              style={{
                                padding: "6px 12px",
                                fontSize: "0.8125rem",
                              }}
                            >
                              {checkingId === s.id
                                ? isFr
                                  ? "Vérification..."
                                  : "Checking..."
                                : isFr
                                  ? "Vérifier maintenant"
                                  : "Check now"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedSubId(
                                  selectedSubId === s.id ? null : s.id,
                                )
                              }
                              className="btn-pill btn-outline"
                              style={{
                                padding: "6px 12px",
                                fontSize: "0.8125rem",
                              }}
                            >
                              {selectedSubId === s.id
                                ? isFr
                                  ? "Fermer détails"
                                  : "Hide details"
                                : isFr
                                  ? "Inspecter"
                                  : "Inspect"}
                            </button>
                            <button
                              type="button"
                              disabled={blocked}
                              onClick={() => mutateSub(s.id, "renew")}
                              className="btn-pill btn-accent"
                              style={{
                                padding: "6px 12px",
                                fontSize: "0.8125rem",
                              }}
                            >
                              {isFr
                                ? `Renouveler jusqu’au ${renewal(s)}`
                                : `Renew until ${renewal(s)}`}
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>

                  {selectedSub ? (
                    <div
                      style={{
                        marginTop: 20,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-default)",
                        borderRadius: 14,
                        padding: 20,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 12,
                          flexWrap: "wrap",
                          marginBottom: 12,
                        }}
                      >
                        <div>
                          <h3 style={{ margin: 0, fontSize: "1.0625rem" }}>
                            {selectedSub.companyName} ·{" "}
                            {selectedSub.documentTitle}
                          </h3>
                          <div
                            className="mono"
                            style={{
                              fontSize: "0.75rem",
                              color: "var(--text-muted)",
                            }}
                          >
                            {selectedSub.sourceUrl}
                          </div>
                        </div>
                        <div
                          style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
                        >
                          <span
                            className={`badge ${selectedSub.status === "active" ? "badge-ok" : "badge-warn"}`}
                          >
                            {statusName(selectedSub.status, props.locale)}
                          </span>
                          {selectedSub.monitoringStatus === "paused" ? (
                            <span className="badge badge-warn">
                              {isFr ? "Veille en pause" : "Monitoring paused"}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div
                        style={{
                          fontSize: "0.875rem",
                          color: "var(--text-secondary)",
                          marginBottom: 16,
                        }}
                      >
                        {isFr ? "Fin du suivi" : "Monitoring ends"} ·{" "}
                        {date(selectedSub.expiresAt)}
                        {!props.demo && (
                          <CheckSchedule
                            watch={selectedSub}
                            locale={props.locale}
                            renderedAt={props.renderedAt}
                            disabled={killSwitch || needsVerification}
                          />
                        )}
                      </div>
                      {homepage && (
                        <p className="notice-inline">
                          {isFr
                            ? "Ce suivi vérifie uniquement la page d’accueil. Si les CGU sont sur une autre page, ajoutez un suivi pour cette page."
                            : "This monitor checks the homepage only. If the terms are on a separate page, add a monitor for that page."}{" "}
                          <Link
                            href={cataloguePath(props.locale, homepage, [
                              "tos",
                            ])}
                            prefetch={false}
                            style={{ textDecoration: "underline" }}
                          >
                            {isFr ? "Rechercher les CGU" : "Find the terms"}
                          </Link>
                        </p>
                      )}

                      <div
                        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                      >
                        <a
                          href={selectedSub.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-pill btn-outline"
                          style={{ padding: "6px 12px", fontSize: "0.8125rem" }}
                        >
                          {isFr
                            ? "Ouvrir la page officielle ↗"
                            : "Open official page ↗"}
                        </a>
                        <button
                          type="button"
                          disabled={
                            busy ||
                            selectedSub.status === "expired" ||
                            (selectedSub.status === "paused" && blocked)
                          }
                          onClick={() =>
                            mutateSub(
                              selectedSub.id,
                              selectedSub.status === "paused"
                                ? "resume"
                                : "pause",
                            )
                          }
                          className="btn-pill btn-outline"
                          style={{ padding: "6px 12px", fontSize: "0.8125rem" }}
                        >
                          {selectedSub.status === "paused"
                            ? isFr
                              ? "Reprendre la veille"
                              : "Resume"
                            : isFr
                              ? "Mettre en pause"
                              : "Pause"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => mutateSub(selectedSub.id, "cancel")}
                          className="btn-pill btn-outline"
                          style={{ padding: "6px 12px", fontSize: "0.8125rem" }}
                        >
                          {isFr ? "Arrêter de suivre" : "Unfollow"}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}

          <div hidden={tab !== "follow"} className="step-anim">
            <h2 style={{ margin: "0 0 8px", fontSize: "1.25rem" }}>
              {isFr
                ? "Suivre une entreprise ou une page"
                : "Follow a company or page"}
            </h2>
            <p
              style={{
                margin: "0 0 20px",
                color: "var(--text-secondary)",
                fontSize: "0.9375rem",
              }}
            >
              {isFr
                ? "Saisissez le domaine du site. SilentDiff cherche ses pages officielles. Choisissez les documents à surveiller, puis confirmez le suivi."
                : "Enter the site’s domain. SilentDiff will find its official pages. Select the documents to monitor and confirm."}
            </p>

            <fieldset
              disabled={blocked}
              style={{ padding: 0, border: 0, margin: 0, minWidth: 0 }}
            >
              <RadarDiscovery
                locale={props.locale}
                role="user"
                emailAlertsEnabled={profile.emailAlertsEnabled}
                demo={props.demo}
                initialDomain=""
                initialCategories={discoveryCategories(undefined)}
                initialResults={[]}
                verificationPending={false}
              />
            </fieldset>
          </div>

          {tab === "changes" && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 8px", fontSize: "1.125rem" }}>
                {isFr ? "Changements détectés" : "Detected changes"}
              </h2>
              <p
                style={{
                  margin: "0 0 18px",
                  color: "var(--text-secondary)",
                  fontSize: "0.875rem",
                }}
              >
                {isFr
                  ? "Les modifications détectées sur vos pages suivies apparaissent ici avec un comparateur ligne par ligne."
                  : "Changes detected on your watched pages appear here with a line-by-line diff viewer."}
              </p>

              {props.demo ? (
                <Link
                  href={`/${props.locale}/app/changes/northstar-pricing-v2`}
                  className="btn-pill btn-outline"
                >
                  {isFr
                    ? "Voir un exemple simulé · Northstar Cloud →"
                    : "View sample change · Northstar Cloud →"}
                </Link>
              ) : changes.length === 0 ? (
                <p className="notice-inline">
                  {isFr
                    ? "Aucun changement détecté pour vos suivis."
                    : "No changes detected for your monitored pages."}
                </p>
              ) : (
                changes.map((change) => (
                  <article
                    key={change.id}
                    style={{
                      padding: "16px 0",
                      borderTop: "1px solid var(--border-default)",
                      overflowWrap: "anywhere",
                    }}
                  >
                    <h3 style={{ fontSize: "1rem", margin: "0 0 6px" }}>
                      <Link href={`/${props.locale}/app/changes/${change.id}`}>
                        {change.companyName} · {change.documentTitle} →
                      </Link>
                    </h3>
                    {change.summary && (
                      <p className="change-brief">{change.summary}</p>
                    )}
                    <time dateTime={change.detectedAt}>
                      {date(change.detectedAt)}
                    </time>{" "}
                    ·{" "}
                    <strong>
                      +{change.addedCount} / −{change.removedCount}
                    </strong>
                    <div
                      style={{
                        fontSize: "0.875rem",
                        color: "var(--text-secondary)",
                        marginTop: 4,
                      }}
                    >
                      {change.sourceUrl}
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {tab === "guide" && (
            <div className="step-anim" style={{ maxWidth: 640 }}>
              <h2 style={{ margin: "0 0 8px", fontSize: "1.25rem" }}>
                {isFr ? "Guide rapide d'utilisation" : "Quick User Guide"}
              </h2>

              <div style={{ display: "grid", gap: 14 }}>
                {[
                  {
                    step: "1",
                    title: isFr
                      ? "Trouvez les documents du site"
                      : "Find the site’s documents",
                    body: isFr
                      ? "Dans « Suivre une entreprise », saisissez le domaine et choisissez jusqu’à deux thèmes. Vérifiez les pages proposées avant de confirmer. Si vous connaissez déjà le lien exact, vous pouvez aussi le coller."
                      : "Under Follow a company, enter a domain and pick up to two topics. Review the suggested pages before confirming. You can also paste an exact document link.",
                  },
                  {
                    step: "2",
                    title: isFr ? "Vérifications quotidiennes" : "Daily checks",
                    body: isFr
                      ? `Chaque suivi dure ${props.defaultWindowDays} jours. Renouvelez-le dans « Mes suivis » pour prolonger sa durée.`
                      : `Each monitor runs for ${props.defaultWindowDays} days. Renew it under My Watched Pages to extend it.`,
                  },
                  {
                    step: "3",
                    title: isFr
                      ? "Consultez les changements"
                      : "Review changes",
                    body: isFr
                      ? "Comparez les versions dans « Changements détectés ». Activez les alertes par e-mail dans votre profil pour recevoir les passages modifiés."
                      : "Compare versions under Detected Changes. Enable email alerts in your profile to receive the changed excerpts.",
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    style={{
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-default)",
                      borderRadius: 12,
                      padding: 18,
                      display: "flex",
                      gap: 14,
                    }}
                  >
                    <div
                      className="mono"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        background: "var(--accent-soft)",
                        color: "var(--accent-text)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      {item.step}
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, marginBottom: 4 }}>
                        {item.title}
                      </div>
                      <div
                        style={{
                          fontSize: "0.875rem",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {item.body}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "profile" && (
            <div className="step-anim workspace-profile">
              <h2 style={{ margin: "0 0 8px", fontSize: "1.125rem" }}>
                {isFr ? "Profil et alertes" : "Profile and alerts"}
              </h2>
              <p
                style={{
                  color: "var(--text-secondary)",
                  fontSize: "0.875rem",
                  margin: "0 0 18px",
                }}
              >
                {isFr
                  ? "Gérez votre identité, votre langue d'alerte et votre mot de passe."
                  : "Manage your display name, alert language, and password."}
              </p>

              <div className="profile-fields">
                {props.googleEnabled && (
                  <div style={{ display: "grid", gap: 10 }}>
                    {profile.googleLinked ? (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        {profile.googlePictureUrl && (
                          <img
                            src={profile.googlePictureUrl}
                            width={36}
                            height={36}
                            alt=""
                            referrerPolicy="no-referrer"
                            style={{ borderRadius: "50%" }}
                          />
                        )}
                        <strong>
                          {isFr
                            ? "Compte Google associé"
                            : "Google account linked"}
                        </strong>
                      </div>
                    ) : needsVerification ? (
                      <p className="notice-inline">
                        {isFr
                          ? "Confirmez votre adresse e-mail avant d’associer Google."
                          : "Verify your email before linking Google."}
                      </p>
                    ) : (
                      <>
                        <p className="notice-inline">
                          {isFr
                            ? "Pour associer Google à ce profil, choisissez le compte qui utilise la même adresse e-mail."
                            : "To link Google to this profile, choose the account with the same email address."}
                        </p>
                        <GoogleButton locale={props.locale} mode="link" />
                      </>
                    )}
                  </div>
                )}
                <div>
                  <label
                    htmlFor="usr-email-ro"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    Email
                  </label>
                  <input
                    id="usr-email-ro"
                    type="email"
                    value={profile.email}
                    disabled
                    className="domain-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="usr-name"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr ? "Nom d'affichage" : "Display name"}
                  </label>
                  <input
                    id="usr-name"
                    type="text"
                    maxLength={80}
                    value={displayNameInput ?? profile.displayName}
                    onChange={(e) => setDisplayNameInput(e.target.value)}
                    className="domain-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="usr-lang"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr ? "Langue des alertes email" : "Email alert language"}
                  </label>
                  <select
                    id="usr-lang"
                    value={alertLang ?? profile.alertLanguage}
                    onChange={(e) =>
                      setAlertLang(e.target.value === "fr" ? "fr" : "en")
                    }
                    className="domain-input"
                  >
                    <option value="fr">Français</option>
                    <option value="en">English</option>
                  </select>
                </div>

                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    fontSize: "0.9375rem",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={emailAlerts ?? profile.emailAlertsEnabled}
                    onChange={(e) => setEmailAlerts(e.target.checked)}
                  />
                  <span>
                    {isFr
                      ? "Recevoir les changements et les échecs répétés de vérification par e-mail"
                      : "Email me about changes and repeated check failures"}
                  </span>
                </label>

                {!props.demo && !needsVerification && (
                  <div className="email-test">
                    <button
                      className="btn-pill btn-outline"
                      type="button"
                      disabled={busy}
                      onClick={testAlert}
                    >
                      {isFr ? "Envoyer un e-mail de test" : "Send a test email"}
                    </button>
                    <p>
                      {isFr
                        ? "Un message à votre adresse vérifiée, sans modifier vos préférences. Un test toutes les dix minutes."
                        : "One message to your verified address, with no change to your preferences. One test every ten minutes."}
                    </p>
                  </div>
                )}
                {profile.hasPassword === false ? (
                  <Link href={`/${props.locale}/forgot-password`}>
                    {isFr
                      ? "Définir un mot de passe par e-mail"
                      : "Set a password by email"}
                  </Link>
                ) : (
                  <div
                    style={{
                      borderTop: "1px solid var(--border-hairline)",
                      paddingTop: 14,
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: "0.9375rem",
                        marginBottom: 10,
                      }}
                    >
                      {isFr ? "Changer mon mot de passe" : "Change password"}
                    </div>
                    <small>
                      {isFr
                        ? "Le nouveau mot de passe doit comporter au moins 8 caractères."
                        : "Use at least 8 characters for your new password."}
                    </small>
                    <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
                      <input
                        type="password"
                        placeholder={
                          isFr ? "Mot de passe actuel" : "Current password"
                        }
                        autoComplete="current-password"
                        maxLength={128}
                        aria-label={
                          isFr ? "Mot de passe actuel" : "Current password"
                        }
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="domain-input"
                      />
                      <input
                        type="password"
                        placeholder={
                          isFr
                            ? "Nouveau mot de passe"
                            : "New password (min. 8 chars)"
                        }
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        aria-label={
                          isFr ? "Nouveau mot de passe" : "New password"
                        }
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="domain-input"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={saveProfile}
                  className="btn-pill btn-accent"
                  style={{ width: "fit-content" }}
                >
                  {isFr ? "Enregistrer mon profil" : "Save profile"}
                </button>
                <InstallApp locale={props.locale} />
                {!props.demo && (
                  <DeleteAccount
                    key={profile.id}
                    locale={props.locale}
                    email={profile.email}
                    disabled={busy}
                  />
                )}
                <LegalLinks locale={props.locale} />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
