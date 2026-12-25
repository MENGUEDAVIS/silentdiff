"use client";
import { observatoryPath } from "@/domain/observatory-path";
import { FootprintLink } from "@/components/FootprintLink";
import { Cameroon } from "./Cameroon";
import { inCameroon, type Coverage } from "@/data/cameroon";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { ApiError, requestApi, problemMessage } from "@/components/api";
import type { ChangeSummary } from "@/db/changes";
import { renewalDate, type SubscriptionAction } from "@/domain/subscription";
import { displayDate } from "@/i18n/workspace";
import type { LiveSubscription } from "@/application/runtime-state";
import type { UserProfile } from "@/application/user-auth-store";
import settings from "./AccountSettings.module.css";
import { WeeklyTipsSettings } from "./WeeklyTipsSettings";
import { SettingsGroup } from "./SettingsGroup";
import { GoogleButton } from "@/components/GoogleButton";
import { InstallApp } from "@/components/InstallApp";
import desk from "./ReadingDesk.module.css";
import { DeleteAccount } from "@/components/DeleteAccount";
import { LegalLinks } from "@/components/LegalLinks";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { RadarLogo } from "@/components/RadarLogo";
import { WatchGallery, ChangeFeed } from "./WatchGallery";
import { pendingLink, savePendingLink } from "@/components/pending-link";
import shell from "./WorkspaceShell.module.css";
import { QuickGuide, WorkspaceIcon } from "./QuickGuide";
import { ThemeToggle } from "@/components/ThemeToggle";
import { RadarDiscovery } from "@/components/RadarDiscovery";
import { directPath, discoveryCategories } from "@/domain/discovery";
import { MESSAGES, type Locale } from "@/i18n/messages";
import { ReadingPreferences } from "./ReadingPreferences";
import { emptyProfile, type ReadingProfile } from "@/domain/reading-profile";
import { ReadingSearch } from "@/app/[locale]/before-you-agree/ReadingTools";
import type { recentReadings } from "@/application/supplied-reading";
import { precisionCopy } from "@/i18n/reading-precision";

import { ReadingVisit } from "@/components/ReadingVisit";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";

type TabKey =
  "before-you-agree" | "watched" | "follow" | "changes" | "guide" | "profile";

export function WorkspaceClient(props: {
  locale: Locale;
  initialProfile: UserProfile;
  regional?: readonly Coverage[];
  autoCM?: boolean;
  preferences?: ReadingProfile;
  countryOptions?: readonly { value: string; label: string }[];
  urlLimit?: number;
  savedAnswers?: React.ReactNode;
  recent?: ReturnType<typeof recentReadings>;
  initialSubscriptions: readonly LiveSubscription[];
  initialKillSwitch: boolean;
  defaultWindowDays: number;
  renderedAt: string;
  initialChanges: readonly ChangeSummary[];
  readingEnabled: boolean;
  initialTab: TabKey;
  initialCompany?: string;
  companyBrief?: React.ReactNode;
  suggestedQuestion?: string;
  googleEnabled: boolean;
  demo: boolean;
  verification?: "queued" | "unavailable";
  initialNotice?: string | null;
  initialError?: string | null;
}) {
  const isFr = props.locale === "fr";
  const tab = props.initialTab;
  function setTab(next: TabKey) {
    router.push(
      `/${props.locale}/app${next === "watched" ? "" : "?tab=" + next}`,
    );
  }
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

  function saveProfile(section: "account" | "alerts" | "security") {
    return perform(async () => {
      if (
        section === "security" &&
        (newPassword.length < 8 || newPassword.length > 128)
      )
        throw new ApiError("PASSWORD_TOO_SHORT");
      await requestApi(
        "/api/app/profile",
        z.object({ profile: z.object({ id: z.string() }) }),
        "PATCH",
        {
          ...(section === "account" &&
          displayNameInput !== undefined &&
          displayNameInput.trim() !== profile.displayName
            ? { displayName: displayNameInput }
            : {}),
          ...(section === "alerts" &&
          alertLang &&
          alertLang !== profile.alertLanguage
            ? { alertLanguage: alertLang }
            : {}),
          ...(section === "alerts" &&
          emailAlerts !== undefined &&
          emailAlerts !== profile.emailAlertsEnabled
            ? { emailAlertsEnabled: emailAlerts }
            : {}),
          ...(section === "security" ? { currentPassword, newPassword } : {}),
        },
      );
      if (section === "account") setDisplayNameInput(undefined);
      if (section === "alerts") {
        setAlertLang(undefined);
        setEmailAlerts(undefined);
      }
      if (section === "security") {
        setCurrentPassword("");
        setNewPassword("");
      }
      setFeedback(isFr ? "Modifications enregistrées." : "Changes saved.");
    });
  }

  const navItems: { key: TabKey; label: string }[] = [
    { key: "watched", label: isFr ? "Mes suivis" : "My Watched Pages" },
    {
      key: "follow",
      label: isFr ? "Suivre une entreprise" : "Follow a company",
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
      document.title = `${active.label} | SilentDiff`;
    }
  }, [tab, isFr]);

  const readingCopy = beforeYouAgreeCopy(props.locale);
  const [preferences, setPreferences] = useState(
    props.preferences ?? emptyProfile,
  );
  const preferencePanel = props.readingEnabled ? (
    <ReadingPreferences
      options={props.countryOptions ?? []}
      profile={preferences}
      save={setPreferences}
      demo={props.demo}
      locale={props.locale}
    />
  ) : null;
  const details = precisionCopy[props.locale];
  return (
    <div className={`app-shell ${shell.shell}`} lang={props.locale}>
      <aside
        className="app-sidebar"
        aria-label={isFr ? "Espace personnel" : "Workspace navigation"}
      >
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
                className={shell.item}
              >
                <WorkspaceIcon name={item.key} />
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
          <div className={`workspace-topbar-actions ${shell.actions}`}>
            <ThemeToggle locale={props.locale} />
            <button
              type="button"
              onClick={() => {
                setTab("follow");
                setFeedback(null);
                setErrorMsg(null);
              }}
              className={`btn-pill btn-accent ${shell.add}`}
              aria-label={isFr ? "Suivre une entreprise" : "Follow a company"}
            >
              <WorkspaceIcon name="follow" />
              <span>{isFr ? "Suivre une entreprise" : "Follow a company"}</span>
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
            <section className={`workspace-reading ${desk.container}`}>
              <ReadingVisit />
              <h1>
                {isFr
                  ? "Que voulez-vous vérifier avant d’accepter ?"
                  : "What would you like to check before you agree?"}
              </h1>
              <ReadingSearch
                workspace
                profile={preferences}
                locale={props.locale}
                key={props.suggestedQuestion}
                query={props.suggestedQuestion ?? ""}
                limit={props.urlLimit}
                label={readingCopy.searchLabel}
                placeholder={readingCopy.searchPlaceholder}
                submit={readingCopy.searchSubmit}
                services={[
                  ...new Set(
                    subs
                      .filter(
                        (s) => s.status === "active" || s.status === "expiring",
                      )
                      .map((s) => s.domain),
                  ),
                ]}
              />
              {preferencePanel}
              {props.savedAnswers}
              {props.recent?.length ? (
                <section className="bya-recents">
                  <h2>{details.recent}</h2>
                  <small>{details.temporary}</small>
                  {props.recent.map((item) => (
                    <Link
                      className="bya-service-choice"
                      key={item.id}
                      href={`/${props.locale}/before-you-agree/lecture?reading=${item.id}`}
                    >
                      <strong>{item.domain}</strong>
                      <span>
                        {item.pending ? details.pending : date(item.createdAt)}
                      </span>
                      {item.asked ??
                        (item.question
                          ? readingCopy.questions[item.question]
                          : undefined)}
                    </Link>
                  ))}
                </section>
              ) : null}
            </section>
          )}
          {tab === "watched" && (
            <>
              <WatchGallery
                key={props.initialCompany}
                company={props.initialCompany}
                companyBrief={props.companyBrief}
                readingEnabled={props.readingEnabled}
                locale={props.locale}
                watches={subs}
                changes={changes}
                country={preferences.country}
                demo={props.demo}
                alerts={
                  props.demo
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
                          : "Paused"
                }
                renderedAt={props.renderedAt}
                disabled={killSwitch || needsVerification}
                busy={busy}
                checkingId={checkingId}
                selectedId={selectedSubId}
                inspect={setSelectedSubId}
                check={checkNow}
                mutate={mutateSub}
                renewal={renewal}
                follow={() => setTab("follow")}
                guide={() => setTab("guide")}
              />
              <div
                style={{
                  display: "flex",
                  gap: 12,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <FootprintLink locale={props.locale} />
                <a
                  href={observatoryPath(props.locale)}
                  className="btn-pill btn-outline"
                >
                  {isFr ? "Observatoire du Cameroun" : "Cameroon observatory"} →
                </a>
              </div>
              {!props.initialCompany &&
                inCameroon(preferences.country, props.autoCM) && (
                  <Cameroon
                    inferred={!preferences.country}
                    locale={props.locale}
                    items={props.regional ?? []}
                    stopped={killSwitch}
                  />
                )}
            </>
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
            <ChangeFeed
              locale={props.locale}
              country={preferences.country}
              changes={changes}
              demo={props.demo}
            />
          )}

          {tab === "guide" && (
            <QuickGuide
              locale={props.locale}
              days={props.defaultWindowDays}
              readingEnabled={props.readingEnabled}
              visit={(next) => {
                setTab(next);
                setFeedback(null);
                setErrorMsg(null);
              }}
            />
          )}

          {tab === "profile" && (
            <div className={`step-anim ${settings.settings}`}>
              <header className={settings.identity}>
                <span className={settings.avatar} aria-hidden="true">
                  {profile.googleLinked && profile.googlePictureUrl ? (
                    <img
                      src={profile.googlePictureUrl}
                      width={72}
                      height={72}
                      alt=""
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    (profile.displayName || profile.email)
                      .trim()
                      .split(/\s+/u)
                      .slice(0, 2)
                      .map((word) => Array.from(word)[0])
                      .join("")
                      .toLocaleUpperCase(props.locale)
                  )}
                </span>
                <div>
                  <h1>
                    {profile.displayName ||
                      (isFr ? "Mon compte" : "My account")}
                  </h1>
                  <p>{profile.email}</p>
                </div>
              </header>
              <div className={settings.groups}>
                <SettingsGroup
                  kind="account"
                  title={isFr ? "Mon compte" : "My account"}
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveProfile("account");
                    }}
                  >
                    <div className={settings.pair}>
                      <label>
                        {isFr ? "Nom affiché" : "Display name"}
                        <input
                          id="usr-name"
                          required
                          type="text"
                          autoComplete="nickname"
                          maxLength={80}
                          value={displayNameInput ?? profile.displayName}
                          onChange={(e) => setDisplayNameInput(e.target.value)}
                        />
                      </label>
                      <label>
                        {isFr ? "Adresse e-mail" : "Email address"}
                        <input
                          id="usr-email-ro"
                          type="email"
                          value={profile.email}
                          readOnly
                        />
                      </label>
                    </div>
                    <button
                      type="submit"
                      className="btn-pill btn-accent"
                      disabled={
                        busy ||
                        !displayNameInput?.trim() ||
                        displayNameInput.trim() === profile.displayName
                      }
                    >
                      {isFr ? "Enregistrer mon nom" : "Save name"}
                    </button>
                  </form>
                  {props.googleEnabled &&
                    (profile.googleLinked ? (
                      <strong>
                        {isFr
                          ? "Compte Google associé"
                          : "Google account linked"}
                      </strong>
                    ) : needsVerification ? (
                      <p>
                        {isFr
                          ? "Confirmez votre adresse e-mail avant d’associer Google."
                          : "Verify your email before linking Google."}
                      </p>
                    ) : (
                      <>
                        <p>
                          {isFr
                            ? "Pour associer Google, choisissez le compte qui utilise la même adresse e-mail."
                            : "To link Google, choose the account with the same email address."}
                        </p>
                        <GoogleButton locale={props.locale} mode="link" />
                      </>
                    ))}
                </SettingsGroup>
                {props.readingEnabled && (
                  <ReadingPreferences
                    settings
                    options={props.countryOptions ?? []}
                    profile={preferences}
                    save={setPreferences}
                    demo={props.demo}
                    locale={props.locale}
                  />
                )}
                <SettingsGroup
                  kind="alerts"
                  title={isFr ? "Alertes par e-mail" : "Email alerts"}
                  value={
                    profile.emailAlertsEnabled
                      ? props.demo
                        ? isFr
                          ? "Simulation"
                          : "Simulated"
                        : isFr
                          ? "Activées"
                          : "On"
                      : isFr
                        ? "Désactivées"
                        : "Off"
                  }
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveProfile("alerts");
                    }}
                  >
                    <label className="bya-check">
                      <input
                        type="checkbox"
                        checked={emailAlerts ?? profile.emailAlertsEnabled}
                        onChange={(e) => setEmailAlerts(e.target.checked)}
                      />
                      {isFr
                        ? "Me prévenir en cas de changement ou d’échecs répétés des vérifications"
                        : "Email me about changes and repeated check failures"}
                    </label>
                    {preferences.country && (
                      <p>
                        {isFr
                          ? "Les changements réservés à un autre territoire restent dans votre historique, sans alerte par e-mail."
                          : "Changes limited to another territory stay in your history without an email alert."}
                      </p>
                    )}
                    <label>
                      {isFr ? "Langue des alertes" : "Alert language"}
                      <select
                        id="usr-lang"
                        value={alertLang ?? profile.alertLanguage}
                        onChange={(e) =>
                          setAlertLang(e.target.value === "fr" ? "fr" : "en")
                        }
                      >
                        <option value="fr">Français</option>
                        <option value="en">English</option>
                      </select>
                    </label>
                    <button
                      className="btn-pill btn-accent"
                      type="submit"
                      disabled={
                        busy ||
                        ((emailAlerts ?? profile.emailAlertsEnabled) ===
                          profile.emailAlertsEnabled &&
                          (alertLang ?? profile.alertLanguage) ===
                            profile.alertLanguage)
                      }
                    >
                      {isFr ? "Enregistrer les alertes" : "Save alerts"}
                    </button>
                  </form>
                  {!props.demo && !needsVerification && (
                    <>
                      <p>
                        {isFr
                          ? "Vous pouvez envoyer un test à votre adresse vérifiée toutes les dix minutes."
                          : "You can send a test to your verified address every ten minutes."}
                      </p>
                      <button
                        className="btn-pill btn-outline"
                        type="button"
                        disabled={busy}
                        onClick={testAlert}
                      >
                        {isFr
                          ? "Envoyer un e-mail de test"
                          : "Send a test email"}
                      </button>
                    </>
                  )}
                </SettingsGroup>
                <WeeklyTipsSettings locale={props.locale} />
                <SettingsGroup
                  kind="security"
                  title={isFr ? "Sécurité" : "Security"}
                >
                  {profile.hasPassword === false ? (
                    <Link
                      className="btn-pill btn-outline"
                      href={`/${props.locale}/forgot-password`}
                    >
                      {isFr
                        ? "Définir un mot de passe par e-mail"
                        : "Set a password by email"}
                    </Link>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void saveProfile("security");
                      }}
                    >
                      <div className={settings.pair}>
                        <label>
                          {isFr ? "Mot de passe actuel" : "Current password"}
                          <input
                            type="password"
                            autoComplete="current-password"
                            required
                            maxLength={128}
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                          />
                        </label>
                        <label>
                          {isFr ? "Nouveau mot de passe" : "New password"}
                          <input
                            type="password"
                            required
                            autoComplete="new-password"
                            minLength={8}
                            maxLength={128}
                            aria-describedby="password-hint"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                          />
                        </label>
                      </div>
                      <p id="password-hint">
                        {isFr
                          ? "Choisissez au moins 8 caractères."
                          : "Choose at least 8 characters."}
                      </p>
                      <button
                        className="btn-pill btn-accent"
                        type="submit"
                        disabled={busy}
                      >
                        {isFr ? "Changer mon mot de passe" : "Change password"}
                      </button>
                    </form>
                  )}
                </SettingsGroup>
                <SettingsGroup
                  kind="privacy"
                  title={
                    isFr ? "Données et confidentialité" : "Data and privacy"
                  }
                >
                  <p>
                    {isFr
                      ? "Gardez une copie de vos données de compte au format JSON."
                      : "Keep a copy of your account data in JSON format."}
                  </p>
                  <a
                    href="/api/app/account/export"
                    download
                    className="btn-pill btn-outline"
                  >
                    {isFr ? "Télécharger mes données" : "Download my data"}
                  </a>
                  {!props.demo && (
                    <DeleteAccount
                      key={profile.id}
                      locale={props.locale}
                      email={profile.email}
                      disabled={busy}
                    />
                  )}
                </SettingsGroup>
                <SettingsGroup
                  kind="install"
                  title={isFr ? "Installer SilentDiff" : "Install SilentDiff"}
                >
                  <InstallApp locale={props.locale} />
                </SettingsGroup>
              </div>
              <LegalLinks locale={props.locale} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
