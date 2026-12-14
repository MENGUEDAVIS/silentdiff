"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { ApiError, requestApi, problemMessage } from "@/components/api";
import type { ChangeSummary } from "@/db/changes";
import { renewalDate, type SubscriptionAction } from "@/domain/subscription";
import { categoryName, statusName, displayDate } from "@/i18n/workspace";
import type {
  LiveSubscription,
  UserAccountRecord,
} from "@/application/runtime-state";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { RadarLogo } from "@/components/RadarLogo";
import { CompanyLogo } from "@/components/CompanyLogo";
import { pendingLink, savePendingLink } from "@/components/pending-link";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { PublicCatalogueCompany } from "@/data/catalogue";
import {
  directPath,
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
} from "@/domain/discovery";
import type { Locale } from "@/i18n/messages";

type TabKey = "watched" | "follow" | "changes" | "guide" | "profile";

export function WorkspaceClient(props: {
  locale: Locale;
  initialProfile: Omit<UserAccountRecord, "passwordHash">;
  initialSubscriptions: readonly LiveSubscription[];
  suggestedCompanies: readonly PublicCatalogueCompany[];
  initialKillSwitch: boolean;
  defaultWindowDays: number;
  renderedAt: string;
  initialChanges: readonly ChangeSummary[];
  showChanges: boolean;
  demo: boolean;
  verification?: "queued" | "unavailable";
  initialNotice?: string | null;
  initialError?: string | null;
}) {
  const isFr = props.locale === "fr";
  const [tab, setTab] = useState<TabKey>(
    props.showChanges ? "changes" : "watched",
  );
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

  // Follow a Company form — ALWAYS starts completely empty (never pre-filled)
  const [companyName, setCompanyName] = useState("");
  const [documentTitle, setDocumentTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [category, setCategory] = useState<DocumentCategory>("tos");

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

  function followDocument() {
    return perform(async () => {
      const { subscription } = await requestApi(
        "/api/app/subscriptions",
        subscriptionResponse,
        "POST",
        { companyName, documentTitle, category, sourceUrl },
      );
      setCompanyName("");
      setDocumentTitle("");
      setSourceUrl("");
      setFilterCategory("all");
      setFilterQuery("");
      setSelectedSubId(subscription.id);
      setFeedback(
        props.demo
          ? isFr
            ? "Suivi simulé. Aucun e-mail ne sera envoyé."
            : "Simulated monitor. No email will be sent."
          : isFr
            ? `Suivi activé pour ${companyName} · ${documentTitle}.`
            : `Monitoring started for ${companyName} · ${documentTitle}.`,
      );
      setTab("watched");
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
          {!props.demo && !profile.emailAlertsEnabled && tab !== "profile" && (
            <div className="notice-inline" style={{ marginBottom: 18 }}>
              {isFr
                ? "Les alertes par e-mail sont désactivées. Les changements restent visibles ici."
                : "Email alerts are off. You can still see changes here."}{" "}
              <button
                type="button"
                className="btn-pill btn-outline"
                onClick={() => setTab("profile")}
              >
                {isFr ? "Gérer les alertes" : "Manage alerts"}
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
                      ? "Ajoutez l'URL d'une page Tarifs, CGU, Politique de confidentialité ou Documentation API. SilentDiff la vérifie automatiquement et vous alerte uniquement en cas de modification réelle."
                      : "Add any Pricing, Terms of Service, Privacy Policy, or API documentation URL. SilentDiff checks it automatically and alerts you only when real text changes."}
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
                            <div>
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
                                  <div>
                                    {isFr ? "Dernière lecture" : "Last checked"}{" "}
                                    · {date(s.lastCheckedAt)}
                                  </div>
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
                        {isFr
                          ? `Dernière vérification · ${date(selectedSub.lastCheckedAt)}. Fin du suivi le ${date(selectedSub.expiresAt)}.`
                          : `Last checked · ${date(selectedSub.lastCheckedAt)}. Monitoring ends on ${date(selectedSub.expiresAt)}.`}
                      </div>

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

          {tab === "follow" && (
            <div className="step-anim">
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
                  ? "Pour suivre des CGU, collez le lien HTTPS des conditions. Seule cette page est surveillée. La première lecture sert de référence pour les vérifications quotidiennes."
                  : "To track terms, paste the HTTPS link to the terms themselves. Only that page is monitored. The first copy is the baseline for daily checks."}
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void followDocument();
                }}
                style={{
                  display: "grid",
                  gap: 14,
                  maxWidth: 540,
                  marginBottom: 28,
                }}
              >
                <div>
                  <label
                    htmlFor="follow-company"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr ? "Nom de l'entreprise" : "Company name"}
                  </label>
                  <input
                    id="follow-company"
                    maxLength={120}
                    type="text"
                    required
                    placeholder={
                      isFr
                        ? "ex. Stripe, Linear, Notion..."
                        : "e.g. Stripe, Linear, Notion..."
                    }
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="domain-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="follow-title"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr ? "Titre du document" : "Document title"}
                  </label>
                  <input
                    id="follow-title"
                    maxLength={160}
                    type="text"
                    required
                    placeholder={
                      isFr
                        ? "ex. Page Tarifs, CGU, Politique de confidentialité"
                        : "e.g. Pricing Page, Terms of Service, Privacy Policy"
                    }
                    value={documentTitle}
                    onChange={(e) => setDocumentTitle(e.target.value)}
                    className="domain-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="follow-url"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr ? "URL officielle (HTTPS)" : "Official HTTPS URL"}
                  </label>
                  <input
                    id="follow-url"
                    type="url"
                    required
                    placeholder={
                      isFr
                        ? "https://exemple.com/cgu"
                        : "https://example.com/terms"
                    }
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    className="domain-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="follow-cat"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr ? "Catégorie" : "Category"}
                  </label>
                  <select
                    id="follow-cat"
                    value={category}
                    onChange={(e) =>
                      setCategory(
                        z.enum(DOCUMENT_CATEGORIES).parse(e.target.value),
                      )
                    }
                    className="domain-input"
                  >
                    {DOCUMENT_CATEGORIES.map((value) => (
                      <option key={value} value={value}>
                        {categoryName(value, props.locale)}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={
                    blocked ||
                    !companyName.trim() ||
                    !documentTitle.trim() ||
                    !sourceUrl.trim()
                  }
                  className="btn-pill btn-accent"
                  style={{ width: "fit-content" }}
                >
                  {isFr ? "Activer la surveillance →" : "Start watching →"}
                </button>
              </form>

              <div
                style={{
                  paddingTop: 18,
                  borderTop: "1px solid var(--border-hairline)",
                }}
              >
                <div
                  style={{
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    color: "var(--text-muted)",
                    marginBottom: 10,
                  }}
                >
                  {isFr
                    ? "Suggestions rapides (cliquez pour pré-remplir le formulaire si vous le souhaitez)"
                    : "Quick suggestions (click to fill the form if you wish)"}
                </div>
                <div
                  className="brand-logo-row"
                  style={{ justifyContent: "flex-start" }}
                >
                  {props.suggestedCompanies.map((c) => {
                    const firstDoc = c.documents[0];
                    if (!firstDoc) return null;
                    return (
                      <button
                        key={c.slug}
                        type="button"
                        className="brand-pick"
                        onClick={() => {
                          setCompanyName(c.name);
                          setDocumentTitle(firstDoc.title);
                          setSourceUrl(firstDoc.officialUrl);
                          setCategory(firstDoc.category);
                        }}
                      >
                        <CompanyLogo icon={c} size={32} />
                        <span>{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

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
              <p style={{ margin: "0 0 22px", color: "var(--text-secondary)" }}>
                {isFr
                  ? "Comment tirer le meilleur parti de SilentDiff en 3 étapes simples :"
                  : "How to get the most out of SilentDiff in 3 simple steps:"}
              </p>

              <div style={{ display: "grid", gap: 14 }}>
                {[
                  {
                    step: "1",
                    title: isFr
                      ? "Ajoutez vos propres URLs officielles"
                      : "Add your own official URLs",
                    body: isFr
                      ? "Ouvrez l'onglet « + Suivre une entreprise », indiquez le nom de l'entreprise, le document (Tarifs, CGU, Confidentialité, API) et son lien HTTPS exact."
                      : "Open « + Follow a company », enter the company name, document title (Pricing, Terms, Privacy, API), and its exact HTTPS link.",
                  },
                  {
                    step: "2",
                    title: isFr
                      ? "Surveillance automatique et dédupliquée"
                      : "Automatic, deduplicated monitoring",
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
            <div className="step-anim" style={{ maxWidth: 480 }}>
              <h2 style={{ margin: "0 0 8px", fontSize: "1.125rem" }}>
                {isFr
                  ? "Profil & Préférences d'alerte"
                  : "Profile & Alert Preferences"}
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

              <div style={{ display: "grid", gap: 14 }}>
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
                      ? "Recevoir un email dès qu'un changement est détecté"
                      : "Receive an email whenever a change is detected"}
                  </span>
                </label>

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
                  <div style={{ display: "grid", gap: 10 }}>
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
                          ? "Nouveau mot de passe (min. 8 caractères)"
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

                <button
                  type="button"
                  disabled={busy}
                  onClick={saveProfile}
                  className="btn-pill btn-accent"
                  style={{ width: "fit-content" }}
                >
                  {isFr ? "Enregistrer mon profil" : "Save profile"}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
