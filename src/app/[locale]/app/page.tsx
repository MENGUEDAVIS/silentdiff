import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { getUserAuthStore } from "@/application/user-auth-store";
import {
  getAdminSettings,
  listUserSubscriptions,
} from "@/application/runtime-state";
import { toLiveSubscription } from "@/application/subscription-view";
import { WorkspaceClient } from "@/components/WorkspaceClient";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { isLocale } from "@/i18n/messages";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "fr" ? "Tableau de bord" : "Workspace",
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
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );

  if (!session?.role) {
    redirect(`/${safeLocale}/login`);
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
        repository.changes.listForUser(session.userId),
      ])
    : [listUserSubscriptions(session.userId), getAdminSettings(), []];

  return (
    <WorkspaceClient
      locale={safeLocale}
      initialProfile={profile}
      initialSubscriptions={subscriptions}
      suggestedCompanies={PUBLIC_CATALOGUE_COMPANIES}
      initialKillSwitch={settings.killSwitchActive}
      defaultWindowDays={settings.defaultWindowDays}
      renderedAt={new Date().toISOString()}
      initialChanges={changes}
      showChanges={tab === "changes"}
      demo={config.demoMode}
      verification={
        verification === "queued" || verification === "unavailable"
          ? verification
          : undefined
      }
      initialNotice={
        monitoring === "activated"
          ? partial === "1"
            ? safeLocale === "fr"
              ? "Une partie des suivis sélectionnés est active. Consultez les détails dans votre espace."
              : "Some selected monitors are active. Review the results in your workspace."
            : safeLocale === "fr"
              ? "Le suivi des pages sélectionnées est activé."
              : "Monitoring is active for the selected pages."
          : verified === "1" && profile.emailVerifiedAt
            ? safeLocale === "fr"
              ? "Votre adresse email a bien été vérifiée."
              : "Your email address has been verified."
            : null
      }
      initialError={
        error === "invalid_verify_token"
          ? safeLocale === "fr"
            ? "Ce lien de vérification est invalide, expiré ou appartient à un autre compte."
            : "This verification link is invalid, expired, or belongs to a different account."
          : null
      }
    />
  );
}
