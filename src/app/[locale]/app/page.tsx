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
  const { verified, verification, tab, error, monitoring, partial } =
    await searchParams;
  const safeLocale = isLocale(locale) ? locale : "en";
  const config = loadConfig();
  const session = await requestSession(config);
  if (!session?.role) {
    const next =
      tab === "changes" || tab === "profile" || tab === "before-you-agree"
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
    : [listUserSubscriptions(session.userId), getAdminSettings(), []];

  return (
    <WorkspaceClient
      locale={safeLocale}
      initialProfile={profile}
      initialSubscriptions={subscriptions}
      initialKillSwitch={settings.killSwitchActive}
      defaultWindowDays={settings.defaultWindowDays}
      renderedAt={new Date().toISOString()}
      initialChanges={changes}
      readingEnabled={config.flags.enableBeforeYouAgree}
      initialTab={
        config.flags.enableBeforeYouAgree && tab === "before-you-agree"
          ? tab
          : tab === "profile" || tab === "changes"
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
