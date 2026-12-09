import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { getUserAuthStore } from "@/application/user-auth-store";
import {
  getAdminSettings,
  getUserProfile,
  listAllCompanies,
  listUserSubscriptions,
} from "@/application/runtime-state";
import { toLiveSubscription } from "@/application/subscription-view";
import { WorkspaceClient } from "@/components/WorkspaceClient";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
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
  const { verified, error, monitoring, partial } = await searchParams;
  const safeLocale = isLocale(locale) ? locale : "en";
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );

  if (!session) {
    redirect(`/${safeLocale}/login`);
  }

  // Strict separation: an instance_admin session cannot enter the standard user workspace
  if (session.role === "instance_admin") {
    redirect(`/${safeLocale}/admin`);
  }

  const persistentData = config.demoMode
    ? null
    : await Promise.all([
        getUserAuthStore().getUserProfile(session.userId),
        getRuntimePostgresRepository().listUserSubscriptions(session.userId),
        getRuntimePostgresRepository().getInstanceSettings(),
      ]);
  const profile = persistentData?.[0] ??
    getUserProfile(session.userId) ?? {
      id: session.userId,
      email: session.email,
      displayName: session.email.split("@")[0] ?? "User",
      alertLanguage: safeLocale,
      emailAlertsEnabled: true,
      createdAt: "2026-12-06",
    };
  const subscriptions = persistentData
    ? persistentData[1].map(toLiveSubscription)
    : listUserSubscriptions(session.userId);
  const killSwitch =
    persistentData?.[2].killSwitchActive ?? getAdminSettings().killSwitchActive;

  return (
    <WorkspaceClient
      locale={safeLocale}
      initialProfile={profile}
      initialSubscriptions={subscriptions}
      suggestedCompanies={listAllCompanies()}
      initialKillSwitch={killSwitch}
      initialNotice={
        monitoring === "activated"
          ? partial === "1"
            ? safeLocale === "fr"
              ? "Une partie des suivis sélectionnés est activée; consultez les détails dans votre espace."
              : "Some selected monitors are active; review the results in your workspace."
            : safeLocale === "fr"
              ? "Le suivi des pages sélectionnées est activé."
              : "Monitoring is active for the selected pages."
          : verified === "1"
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
