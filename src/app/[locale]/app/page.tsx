import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { loadConfig } from "@/config";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { isLocale } from "@/i18n/messages";

export const metadata = {
  robots: { index: false, follow: false },
};

interface AppPageProps {
  params: Promise<{ locale: string }>;
}

export default async function AuthenticatedWorkspacePage({ params }: AppPageProps) {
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

  if (!session) {
    redirect(`/${safeLocale}/login`);
  }

  return (
    <main className="container" style={{ padding: "48px 24px" }}>
      <h1>{safeLocale === "fr" ? "Espace de travail SilentDiff" : "SilentDiff Workspace"}</h1>
      <p>{session.email}</p>
    </main>
  );
}
