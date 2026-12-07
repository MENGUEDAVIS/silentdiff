import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import {
  getAdminSettings,
  getUserProfile,
  listAllCompanies,
  listUserSubscriptions,
} from "@/application/runtime-state";
import { WorkspaceClient } from "@/components/WorkspaceClient";
import { loadConfig } from "@/config";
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
  searchParams: Promise<{ verified?: string; error?: string }>;
}

export default async function AuthenticatedWorkspacePage({
  params,
  searchParams,
}: AppPageProps) {
  const { locale } = await params;
  const { verified, error } = await searchParams;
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

  const profile = getUserProfile(session.userId) ?? {
    id: session.userId,
    email: session.email,
    displayName: session.email.split("@")[0] ?? "User",
    alertLanguage: safeLocale,
    emailAlertsEnabled: true,
    createdAt: "2026-12-06",
  };

  return (
    <WorkspaceClient
      locale={safeLocale}
      initialProfile={profile}
      initialSubscriptions={listUserSubscriptions(session.userId)}
      suggestedCompanies={listAllCompanies()}
      initialKillSwitch={getAdminSettings().killSwitchActive}
      initialNotice={
        verified === "1"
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
