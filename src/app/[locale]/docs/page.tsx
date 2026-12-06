import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { loadPublicConfig } from "@/config";
import { isLocale, MESSAGES } from "@/i18n/messages";

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateStaticParams() {
  return [{ locale: "en" }, { locale: "fr" }];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const { appBaseUrl } = loadPublicConfig();
  const isFr = locale === "fr";
  const title = isFr
    ? "Documentation et auto-hébergement (BYOK) | SilentDiff"
    : "Documentation & Self-Hosting (BYOK) | SilentDiff";
  const description = isFr
    ? "Déployez SilentDiff avec Docker Compose, Context.dev, Resend ou SMTP, et vos propres clés IA (Claude, OpenAI, Gemini, Grok ou AWS Bedrock)."
    : "Deploy SilentDiff with Docker Compose, Context.dev, Resend or SMTP, and Bring Your Own AI Keys (Claude, OpenAI, Gemini, Grok, or AWS Bedrock).";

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
            <a href="https://github.com/MENGUEDAVIS/silentdiff" target="_blank" rel="noreferrer">
              {msg.nav.github}
            </a>
          </nav>
          <div className="header-actions">
            <Link href={`/${otherLocale}/docs`} className="btn-pill btn-outline mono">
              {otherLocale.toUpperCase()}
            </Link>
            <ThemeToggle locale={locale} />
            <Link href={`/${locale}/login`} className="btn-pill btn-ink">
              {msg.nav.startFree}
            </Link>
          </div>
          </ResponsiveNavigation>
        </div>
      </header>

      <main className="container" style={{ maxWidth: 880, padding: "48px 24px 80px" }}>
        <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--accent-text)", marginBottom: 8 }}>
          {isFr ? "Documentation complète" : "Documentation"}
        </div>
        <h1 style={{ margin: "0 0 12px", fontSize: "2.125rem", letterSpacing: "-0.025em" }}>
          {isFr
            ? "Auto-hébergement, BYOK (IA) et architecture SilentDiff"
            : "Self-Hosting, Bring Your Own Keys (AI), and Architecture"}
        </h1>
        <p style={{ margin: "0 0 32px", color: "var(--text-secondary)" }}>
          {isFr
            ? "La version hébergée et la version open source partagent exactement le même code. Aucune fonctionnalité n'est bridée en auto-hébergement."
            : "The hosted service and the open-source self-hosted edition share the exact same codebase. No feature is crippled for self-hosters."}
        </p>

        <h2>{isFr ? "1. Démarrage rapide (Docker Compose)" : "1. Quickstart (Docker Compose)"}</h2>
        <div className="byok-terminal" style={{ marginBottom: 28 }}>
          <pre className="mono">{`git clone https://github.com/MENGUEDAVIS/silentdiff.git
cd silentdiff
cp .env.example .env
docker compose up -d
pnpm install && pnpm db:migrate && pnpm dev`}</pre>
        </div>

        <h2>{isFr ? "2. Bring Your Own Keys (IA) et AWS Bedrock" : "2. Bring Your Own Keys (AI) & AWS Bedrock"}</h2>
        <p style={{ color: "var(--text-secondary)" }}>
          {isFr
            ? "Le diff déterministe reste toujours la source de vérité. La couche IA est optionnelle : vous pouvez la désactiver ou brancher votre propre clé. En production AWS, SilentDiff utilise AWS Bedrock avec un modèle léger et économique (Amazon Nova Lite ou Claude Haiku) pour résumer les diffs sans surcoût."
            : "Deterministic diffing is always the source of truth. The AI explanation layer is optional: disable it or supply your own key. On AWS production, SilentDiff uses AWS Bedrock with a fast, cost-efficient model (Amazon Nova Lite or Claude Haiku) to explain verified diffs."}
        </p>

        <div className="byok-terminal" style={{ marginBottom: 28 }}>
          <pre className="mono">{`# Choose one provider: disabled | anthropic | openai | gemini | grok | bedrock
AI_PROVIDER=bedrock
AI_MODEL=amazon.nova-lite-v1:0 # or anthropic.claude-haiku-4-5-20251001-v1:0
AWS_REGION=us-east-1

# Self-hosted BYOK examples:
# AI_PROVIDER=anthropic  -> ANTHROPIC_API_KEY=sk-ant-...
# AI_PROVIDER=openai     -> OPENAI_API_KEY=sk-...
# AI_PROVIDER=gemini     -> GEMINI_API_KEY=AIza...
# AI_PROVIDER=grok       -> XAI_API_KEY=xai-...`}</pre>
        </div>

        <h2>{isFr ? "3. Context.dev & Emails (Resend ou SMTP)" : "3. Context.dev & Email Delivery (Resend or SMTP)"}</h2>
        <p style={{ color: "var(--text-secondary)" }}>
          {isFr
            ? "Configurez CONTEXT_DEV_API_KEY (ou utilisez la connexion OAuth Context.dev depuis les paramètres de votre espace). Pour les notifications, branchez Resend (RESEND_API_KEY) ou votre propre serveur SMTP (SMTP_URL). En mode démo (SILENTDIFF_DEMO_MODE=true), aucune clé payante n'est requise."
            : "Configure CONTEXT_DEV_API_KEY (or connect your Context.dev account from workspace settings). For notifications, configure Resend (RESEND_API_KEY) or any SMTP server (SMTP_URL). In demo mode (SILENTDIFF_DEMO_MODE=true), zero paid credentials are required."}
        </p>

        <h2>{isFr ? "4. Sécurité (OWASP Top 10)" : "4. Security (OWASP Top 10)"}</h2>
        <ul style={{ color: "var(--text-secondary)", paddingLeft: 20 }}>
          <li>{isFr ? "Contrôle d'accès serveur strict (A01) : chaque route /app/* et /api/app/* vérifie la session signée et la propriété userId." : "Strict server-side access control (A01): every /app/* and /api/app/* route enforces signed session and userId ownership."}</li>
          <li>{isFr ? "Protection SSRF (A10) : blocage des IP privées, loopback, métadonnées cloud (169.254.169.254) et IPv4 mappées en IPv6 hexadécimal." : "SSRF protection (A10): blocks private IPs, loopback, cloud metadata (169.254.169.254), and hex-encoded IPv4-mapped IPv6."}</li>
          <li>{isFr ? "Webhooks signés : HMAC-SHA256 sur octets bruts avant JSON.parse, comparaison en temps constant et fenêtre anti-rejeu de 300 s." : "Signed webhooks: raw-body HMAC-SHA256 before JSON parsing, constant-time compare, and 300s replay window."}</li>
          <li>{isFr ? "Anti prompt-injection (LLM01) : chaque extrait cité par l'IA est vérifié contre les captures immuables avant affichage." : "Prompt-injection defense (LLM01): every AI-cited passage is verified against immutable snapshots before display."}</li>
        </ul>
      </main>
    </div>
  );
}
