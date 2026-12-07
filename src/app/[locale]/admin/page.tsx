import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import {
  getAdminAnalytics,
  getAdminProfile,
  getAdminSettings,
  listSharedSources,
} from "@/application/runtime-state";
import { AdminConsoleClient } from "@/components/AdminConsoleClient";
import { loadConfig } from "@/config";
import { isLocale } from "@/i18n/messages";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "fr" ? "Control Center Admin" : "Admin Control Center",
    robots: { index: false, follow: false },
  };
}

interface AdminPageProps {
  params: Promise<{ locale: string }>;
}

export default async function InstanceAdminPage({ params }: AdminPageProps) {
  const { locale } = await params;
  const safeLocale = isLocale(locale) ? locale : "en";
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );

  if (!session || session.role !== "instance_admin") {
    redirect(`/${safeLocale}/admin/login`);
  }

  const profile = getAdminProfile(session.userId) ?? {
    id: session.userId,
    email: session.email,
    displayName: "Instance Operator",
    createdAt: "2026-12-01",
  };

  return (
    <AdminConsoleClient
      locale={safeLocale}
      initialProfile={profile}
      initialSettings={getAdminSettings()}
      initialSharedSources={listSharedSources()}
      initialAnalytics={getAdminAnalytics()}
      aiProvider={config.aiProvider}
      aiModel={config.aiModel ?? "default"}
      hasContextKey={Boolean(config.contextDevApiKey)}
      hasBedrockKey={Boolean(config.awsBearerTokenBedrock)}
    />
  );
}
