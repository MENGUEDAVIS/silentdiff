import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin, loadAdminPanel } from "@/application/admin";
import { AdminConsoleClient } from "@/components/AdminConsoleClient";
import { isLocale } from "@/i18n/messages";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "fr" ? "Administration" : "Admin Control Center",
    robots: { index: false, follow: false },
  };
}

interface AdminPageProps {
  params: Promise<{ locale: string }>;
}

export default async function InstanceAdminPage({ params }: AdminPageProps) {
  const { locale } = await params;
  const safeLocale = isLocale(locale) ? locale : "en";
  const auth = await requireAdmin();
  if (!auth) redirect(`/${safeLocale}/admin/login`);
  const { profile, config } = auth;
  const { settings, sharedSources, analytics } = await loadAdminPanel(config);

  return (
    <AdminConsoleClient
      locale={safeLocale}
      initialProfile={profile}
      initialSettings={settings}
      initialSharedSources={sharedSources}
      initialAnalytics={analytics}
      demo={config.demoMode}
      forcedStop={
        !config.demoMode && Boolean(config.enforcedLimits?.killSwitchActive)
      }
      aiProvider={
        config.flags.enableAiExplainer ? config.aiProvider : "disabled"
      }
      aiModel={config.aiModel ?? "default"}
      hasContextKey={Boolean(config.contextDevApiKey)}
      hasBedrockKey={Boolean(config.awsBearerTokenBedrock)}
    />
  );
}
