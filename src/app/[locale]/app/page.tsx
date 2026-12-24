import { inCameroon } from "@/data/cameroon";
import { countryHint } from "@/application/country-hint";
import { CompanyBrief } from "@/components/CompanyBrief";
import { personalBrief } from "@/application/personal-brief";
import { tipQuestion } from "@/i18n/silent-tips";
import { isWorkspaceTab } from "@/application/auth-destination";
import { demoChanges } from "@/application/demo-change";
import { SavedAnswers } from "@/components/SavedAnswers";
import { savedAnswers } from "@/application/saved-answers";
import { countryOptions } from "@/i18n/reading-precision";
import { readingProfiles } from "@/application/reading-profile";
import { MAX_URL_LENGTH } from "@/domain/url";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { recentReadings } from "@/application/supplied-reading";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requestSession } from "@/application/request-session";
import { getUserAuthStore } from "@/application/user-auth-store";
import {
  getAdminSettings,
  listUserSubscriptions,
} from "@/application/runtime-state";
import { toLiveSubscription } from "@/application/subscription-view";
import { WorkspaceClient } from "@/components/WorkspaceClient";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { isLocale } from "@/i18n/messages";
import { googleMessage } from "@/i18n/google-auth";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "fr" ? "Tableau de bord" : "Workspace",
    referrer: "strict-origin",
    robots: { index: false, follow: false },
  };
}

interface AppPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    verified?: string;
    verification?: string;
    tab?: string;
    company?: string;
    tip?: string;
    saved?: string;
    error?: string;
    monitoring?: string;
    partial?: string;
  }>;
}

export default async function AuthenticatedWorkspacePage({
  params,
  searchParams,
}: AppPageProps) {
  const { locale } = await params;
  const {
    verified,
    verification,
    tab,
    company,
    tip,
    saved,
    error,
    monitoring,
    partial,
  } = await searchParams;
  const safeLocale = isLocale(locale) ? locale : "en";
  const config = loadConfig();
  const session = await requestSession(config);
  if (!session?.role) {
    const next = isWorkspaceTab(tab)
      ? `?next=${encodeURIComponent(`/${safeLocale}/app?tab=${tab}`)}`
      : "";
    redirect(`/${safeLocale}/login${next}`);
  }

  // Strict separation: an instance_admin session cannot enter the standard user workspace
  if (session.role === "instance_admin") {
    redirect(`/${safeLocale}/admin`);
  }

  const profile = await getUserAuthStore().getUserProfile(session.userId);
  if (!profile || profile.email !== session.email)
    redirect(`/${safeLocale}/login`);
  const repository = config.demoMode ? null : getRuntimePostgresRepository();
  const [subscriptions, settings, changes] = repository
    ? await Promise.all([
        repository
          .listUserSubscriptions(session.userId)
          .then((rows) => rows.map(toLiveSubscription)),
        repository.getInstanceSettings(),
        repository.changes.listForUser(session.userId, safeLocale),
      ])
    : [
        listUserSubscriptions(session.userId),
        getAdminSettings(),
        demoChanges(safeLocale),
      ];

  const browser = z.uuid().safeParse((await cookies()).get("sd_bya")?.value);
  const preferences = config.flags.enableBeforeYouAgree
    ? await readingProfiles(config, browser.data).get(session.userId)
    : undefined;
  const showSelection =
    !!repository &&
    config.flags.enableBeforeYouAgree &&
    !company &&
    (!tab || tab === "watched");
  const autoCM =
    showSelection &&
    countryHint(
      await headers(),
      !!config.enableCountryHint,
      preferences?.country,
    ) === "CM";
  const regional =
    showSelection && inCameroon(preferences?.country ?? "", autoCM)
      ? await repository.library.regional(true)
      : [];
  const view = !tab
    ? await personalBrief(
        company,
        subscriptions,
        repository,
        preferences?.country ?? "",
        safeLocale,
      )
    : undefined;
  const selected = view?.domain;
  const brief = view?.brief;
  const archive = savedAnswers(config, session.userId, browser.data);
  const savedId =
    tab === "before-you-agree" ? z.uuid().safeParse(saved).data : undefined;
  return (
    <WorkspaceClient
      savedAnswers={
        config.flags.enableBeforeYouAgree ? (
          <SavedAnswers
            items={await archive.list()}
            answer={savedId ? await archive.load(savedId) : null}
            locale={safeLocale}
          />
        ) : null
      }
      countryOptions={
        config.flags.enableBeforeYouAgree ? countryOptions(safeLocale) : []
      }
      preferences={preferences}
      regional={regional}
      autoCM={autoCM}
      suggestedQuestion={
        tab === "before-you-agree" ? tipQuestion(safeLocale, tip) : undefined
      }
      companyBrief={
        brief && selected ? (
          <CompanyBrief
            brief={brief}
            ai={config.flags.enableReadingAi && !settings.killSwitchActive}
            concerns={preferences?.concerns}
            locale={safeLocale}
            domain={selected}
            demo={config.demoMode}
            readingEnabled={config.flags.enableBeforeYouAgree}
          />
        ) : undefined
      }
      urlLimit={MAX_URL_LENGTH}
      recent={
        config.flags.enableBeforeYouAgree && browser.success
          ? recentReadings(config, browser.data, session.userId)
          : []
      }
      locale={safeLocale}
      initialProfile={profile}
      initialSubscriptions={subscriptions}
      initialKillSwitch={settings.killSwitchActive}
      defaultWindowDays={settings.defaultWindowDays}
      renderedAt={new Date().toISOString()}
      initialChanges={changes}
      initialCompany={selected}
      readingEnabled={config.flags.enableBeforeYouAgree}
      initialTab={
        isWorkspaceTab(tab) &&
        (tab !== "before-you-agree" || config.flags.enableBeforeYouAgree)
          ? tab
          : "watched"
      }
      googleEnabled={Boolean(config.googleOAuth)}
      demo={config.demoMode}
      verification={
        verification === "queued" || verification === "unavailable"
          ? verification
          : undefined
      }
      initialNotice={
        monitoring === "activated"
          ? config.demoMode
            ? safeLocale === "fr"
              ? "Suivi simulé. Aucun e-mail ne sera envoyé."
              : "Simulated monitor. No email will be sent."
            : partial === "1"
              ? safeLocale === "fr"
                ? "Une partie des suivis sélectionnés est active. Consultez les détails dans votre espace."
                : "Some selected monitors are active. Review the results in your workspace."
              : safeLocale === "fr"
                ? "Suivi activé. La première lecture sert de référence. Les vérifications quotidiennes signalent ensuite les changements."
                : "Monitoring is active. The first copy is the baseline. Daily checks report subsequent changes."
          : verified === "1" && profile.emailVerifiedAt
            ? safeLocale === "fr"
              ? "Votre adresse email a bien été vérifiée."
              : "Your email address has been verified."
            : null
      }
      initialError={
        error === "alerts_unconfirmed"
          ? safeLocale === "fr"
            ? "Le suivi est actif. Vérifiez l’activation des alertes dans votre profil."
            : "Monitoring is active. Check your email preferences in your profile."
          : error === "invalid_verify_token"
            ? safeLocale === "fr"
              ? "Ce lien de vérification est invalide, expiré ou appartient à un autre compte."
              : "This verification link is invalid, expired, or belongs to a different account."
            : googleMessage(error, safeLocale)
      }
    />
  );
}
