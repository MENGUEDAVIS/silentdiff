import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicFooter } from "@/components/LegalLinks";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { requestSession } from "@/application/request-session";
import { loadConfig, loadPublicConfig } from "@/config";
import { isLocale, MESSAGES } from "@/i18n/messages";

interface PageProps {
  params: Promise<{ locale: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const { appBaseUrl } = loadPublicConfig();
  const isFr = locale === "fr";
  const title = isFr
    ? "Documentation et auto-hébergement (BYOK)"
    : "Documentation & Self-Hosting (BYOK)";
  const description = isFr
    ? "Déployez SilentDiff avec Docker Compose, Context.dev, Resend et vos propres clés IA (Claude, OpenAI, Gemini, Grok ou AWS Bedrock)."
    : "Deploy SilentDiff with Docker Compose, Context.dev, Resend, and Bring Your Own AI Keys (Claude, OpenAI, Gemini, Grok, or AWS Bedrock).";

  return {
    title,
    description,
    alternates: {
      canonical: `${appBaseUrl}/${locale}/docs`,
      languages: {
        en: `${appBaseUrl}/en/docs`,
        fr: `${appBaseUrl}/fr/docs`,
        "x-default": `${appBaseUrl}/en/docs`,
      },
    },
    openGraph: {
      title,
      description,
      url: `${appBaseUrl}/${locale}/docs`,
      siteName: "SilentDiff",
      locale: isFr ? "fr_FR" : "en_US",
      type: "article",
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function DocsPage({ params }: PageProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const msg = MESSAGES[locale];
  const session = await requestSession(loadConfig());
  const isFr = locale === "fr";
  const otherLocale = isFr ? "en" : "fr";

  return (
    <div lang={locale}>
      <header className="site-header">
        <div className="container header-inner">
          <Link href={`/${locale}`} className="brand">
            <RadarLogo />
            <span>SilentDiff</span>
          </Link>
          <ResponsiveNavigation locale={locale}>
            <nav className="nav-links" aria-label="Primary">
              <Link href={`/${locale}/companies`}>{msg.nav.explore}</Link>
              <Link href={`/${locale}#how-it-works`}>{msg.nav.howItWorks}</Link>
              <Link href={`/${locale}/docs`}>{msg.nav.docs}</Link>
              <a
                href="https://github.com/MENGUEDAVIS/silentdiff"
                target="_blank"
                rel="noreferrer"
              >
                {msg.nav.github}
              </a>
            </nav>
            <div className="header-actions">
              <a
                href={`/${otherLocale}/docs`}
                className="btn-pill btn-outline mono"
              >
                {otherLocale.toUpperCase()}
              </a>
              <ThemeToggle locale={locale} />
              <Link
                href={
                  session
                    ? `/${locale}/${session.role === "instance_admin" ? "admin" : "app"}`
                    : `/${locale}/login`
                }
                className="btn-pill btn-ink"
              >
                {session
                  ? isFr
                    ? "Mon espace"
                    : "Dashboard"
                  : msg.nav.startFree}
              </Link>
            </div>
          </ResponsiveNavigation>
        </div>
      </header>

      <main className="container public-inner-page" style={{ maxWidth: 880 }}>
        <div
          style={{
            fontSize: "0.75rem",
            fontWeight: 700,
            textTransform: "uppercase",
            color: "var(--accent-text)",
            marginBottom: 8,
          }}
        >
          {isFr ? "Documentation complète" : "Documentation"}
        </div>
        <h1
          style={{
            margin: "0 0 12px",
            fontSize: "2.125rem",
            letterSpacing: "-0.025em",
          }}
        >
          {isFr
            ? "Auto-hébergement, BYOK (IA) et architecture SilentDiff"
            : "Self-Hosting, Bring Your Own Keys (AI), and Architecture"}
        </h1>
        <p style={{ margin: "0 0 32px", color: "var(--text-secondary)" }}>
          {isFr
            ? "La version hébergée et la version open source partagent exactement le même code. Aucune fonctionnalité n'est bridée en auto-hébergement."
            : "The hosted service and the open-source self-hosted edition share the exact same codebase. No feature is crippled for self-hosters."}
        </p>

        <h2>{isFr ? "1. Essayer la démo locale" : "1. Run the local demo"}</h2>
        <div className="byok-terminal" style={{ marginBottom: 28 }}>
          <pre
            tabIndex={0}
            className="mono"
            aria-label={isFr ? "Commandes de démarrage" : "Startup commands"}
          >{`git clone https://github.com/MENGUEDAVIS/silentdiff.git
cd silentdiff
pnpm install --frozen-lockfile
SILENTDIFF_DEMO_MODE=true pnpm dev`}</pre>
        </div>
        <p>
          {isFr
            ? "La démo conserve les données en mémoire jusqu’au redémarrage. Elle simule les suivis et n’envoie aucun e-mail."
            : "The demo keeps data in memory until restart. It simulates monitoring and sends no email."}
        </p>
        <h2>
          {isFr
            ? "2. Activer les suivis persistants"
            : "2. Enable persistent monitoring"}
        </h2>
        <p>
          {isFr
            ? "Dans votre environnement privé, définissez APP_BASE_URL avec l’adresse HTTPS publique, SESSION_SECRET avec une valeur aléatoire stable, DATABASE_URL avec votre connexion PostgreSQL, SILENTDIFF_DEMO_MODE=false et CONTEXT_DEV_API_KEY. Lancez pnpm db:migrate avant le serveur et pnpm worker:loop dans un processus séparé. Docker Compose de production lance déjà le processus de suivi."
            : "In your private environment, set APP_BASE_URL to the public HTTPS origin, SESSION_SECRET to a stable random value, DATABASE_URL to your PostgreSQL connection, SILENTDIFF_DEMO_MODE=false and CONTEXT_DEV_API_KEY. Run pnpm db:migrate before starting the server, then run pnpm worker:loop separately. Production Docker Compose already starts the worker."}
        </p>
        <p>
          {isFr
            ? "La connexion Context.dev par OAuth sert à identifier le compte. La découverte et la surveillance utilisent la clé et le budget de l’instance."
            : "Context.dev OAuth signs users in. Discovery and monitoring use the instance API key and budget."}
        </p>
        <h2>{isFr ? "3. Envoyer les e-mails" : "3. Deliver emails"}</h2>
        <p>
          {isFr
            ? "Pour envoyer les liens de confirmation, les demandes de réinitialisation et les alertes, configurez EMAIL_PROVIDER=resend, RESEND_API_KEY et EMAIL_FROM avec une adresse autorisée. EMAIL_PROVIDER=local conserve les messages en mémoire."
            : "To deliver verification links, password resets and alerts, configure EMAIL_PROVIDER=resend, RESEND_API_KEY and EMAIL_FROM with an authorized address. EMAIL_PROVIDER=local keeps messages in memory."}
        </p>
        <h2>
          {isFr
            ? "4. Activer les résumés facultatifs"
            : "4. Enable optional summaries"}
        </h2>
        <p>
          {isFr
            ? "Les comparaisons fonctionnent sans IA. Si vous activez les résumés, le fournisseur peut facturer ses appels. Choisissez un modèle accessible dans votre région. Exemple pour AWS Bedrock."
            : "Comparisons work without AI. Enabling summaries may incur provider charges. Choose a model available in your region. The example below uses AWS Bedrock."}
        </p>
        <div className="byok-terminal" style={{ marginBottom: 28 }}>
          <pre
            tabIndex={0}
            className="mono"
            aria-label={
              isFr ? "Configuration Bedrock" : "Bedrock configuration"
            }
          >{`ENABLE_AI_EXPLAINER=true
AI_PROVIDER=bedrock
AI_MODEL=amazon.nova-lite-v1:0
AWS_REGION=us-east-1
AWS_BEARER_TOKEN_BEDROCK=<token>`}</pre>
        </div>
        <h2>{isFr ? "5. Protection des données" : "5. Data protection"}</h2>
        <ul style={{ color: "var(--text-secondary)", paddingLeft: 20 }}>
          <li>
            {isFr
              ? "L’historique des changements dépend des abonnements du compte au moment de la détection."
              : "History is scoped to the account’s subscriptions at detection time."}
          </li>
          <li>
            {isFr
              ? "La capture des pages vérifie les adresses publiques et les redirections."
              : "Document capture checks public addresses and redirects."}
          </li>
          <li>
            {isFr
              ? "Le serveur vérifie la signature HMAC des notifications Context.dev avant de lire leur contenu JSON."
              : "The server verifies the HMAC signature of Context.dev webhooks before parsing JSON."}
          </li>
        </ul>
      </main>
      <PublicFooter locale={locale} />
    </div>
  );
}
