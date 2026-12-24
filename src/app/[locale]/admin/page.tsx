import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin, loadAdminPanel } from "@/application/admin";
import { AdminConsoleClient } from "@/components/AdminConsoleClient";
import type { readReadingUsage } from "@/db/reading-usage";
import { isLocale, type Locale } from "@/i18n/messages";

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
  const panel = await loadAdminPanel(config);
  const { settings, sharedSources, analytics } = panel;

  return (
    <AdminConsoleClient
      locale={safeLocale}
      initialProfile={profile}
      initialSettings={settings}
      initialSharedSources={sharedSources}
      regional={"regional" in panel ? panel.regional : []}
      regionalEnabled={config.flags.enableBeforeYouAgree}
      library={"library" in panel ? panel.library : []}
      initialAnalytics={analytics}
      readingOverview={
        <ReadingOverview
          locale={safeLocale}
          enabled={config.flags.enableBeforeYouAgree}
          ai={config.flags.enableReadingAi}
          stopped={
            settings.killSwitchActive ||
            Boolean(config.enforcedLimits?.killSwitchActive)
          }
          cap={config.readingModelDailyCap}
          usage={"readingUsage" in panel ? panel.readingUsage : undefined}
        />
      }
      demo={config.demoMode}
      forcedStop={
        !config.demoMode && Boolean(config.enforcedLimits?.killSwitchActive)
      }
      aiProvider={config.aiProvider}
      automaticSummaries={config.flags.enableAiExplainer}
      aiModel={config.aiModel ?? "default"}
      hasContextKey={Boolean(config.contextDevApiKey)}
      hasBedrockKey={Boolean(config.awsBearerTokenBedrock)}
    />
  );
}

type Usage = Awaited<ReturnType<typeof readReadingUsage>>;

function ReadingOverview({
  locale,
  enabled,
  ai,
  cap,
  stopped,
  usage,
}: {
  locale: Locale;
  enabled: boolean;
  ai: boolean;
  cap: number;
  stopped: boolean;
  usage?: Usage;
}) {
  const fr = locale === "fr";
  const status = !enabled
    ? fr
      ? "Fonctionnalité désactivée"
      : "Feature disabled"
    : stopped
      ? fr
        ? "Lectures suspendues par l’arrêt global"
        : "Readings paused by global stop"
      : fr
        ? "Lectures activées"
        : "Readings enabled";
  const aiStatus =
    !enabled || stopped || !ai || !usage
      ? fr
        ? "IA de lecture désactivée"
        : "Reading AI disabled"
      : usage.reservedToday >= cap
        ? fr
          ? "Plafond quotidien atteint"
          : "Daily cap reached"
        : fr
          ? "IA de lecture activée"
          : "Reading AI enabled";
  return (
    <section style={{ marginBottom: 24 }}>
      <h2>Before You Agree</h2>
      <p>
        <strong>{status}</strong> · {aiStatus}
      </p>
      {usage && ai && (
        <p>
          {fr
            ? "Appels Bedrock réservés aujourd’hui (UTC)"
            : "Bedrock calls reserved today (UTC)"}{" "}
          · {usage.reservedToday} / {cap}
        </p>
      )}
      {usage ? (
        <ReadingMetrics locale={locale} usage={usage} />
      ) : (
        <p>
          {fr
            ? "La démo n’enregistre ni les visites ni la consommation des modèles."
            : "Demo mode does not record visits or model usage."}
        </p>
      )}
    </section>
  );
}

function ReadingMetrics({ locale, usage }: { locale: Locale; usage: Usage }) {
  const fr = locale === "fr";
  const labels = beforeYouAgreeCopy(locale).questions;
  const format = new Intl.NumberFormat(locale);
  const metrics = [
    [
      fr
        ? "Réponse sourcée jugée utile · navigateurs distincts sur 7 jours"
        : "Sourced answer rated helpful · distinct browsers in 7 days",
      usage.usefulBrowsersWeek,
    ],
    [fr ? "Visites" : "Visits", usage.visits],
    [fr ? "Tests lancés" : "Tests run", usage.requests],
    [
      fr ? "Tests avec au moins une page lue" : "Tests with a complete page",
      usage.successful,
    ],
    [
      fr ? "Tests sans page complète" : "Tests without a complete page",
      usage.measured - usage.successful,
    ],
    [
      fr ? "Navigateurs ayant posé une question" : "Browsers asking questions",
      usage.browsers,
    ],
    [fr ? "Questions posées" : "Questions asked", usage.questions],
    [fr ? "Requêtes vers les sites" : "Fetch attempts", usage.fetches],
    [fr ? "Pages distinctes" : "Distinct pages", usage.pages],
    [fr ? "Pages archivées" : "Archived pages", usage.archived],
    [fr ? "Appels Bedrock" : "Bedrock calls", usage.attempts],
    [
      fr ? "Réponses Bedrock retenues" : "Accepted Bedrock answers",
      usage.successes,
    ],
    [
      fr ? "Appels Context.dev engagés" : "Context.dev call reservations",
      usage.context.calls,
    ],
    [
      fr ? "Crédits Context.dev consommés" : "Context.dev credits used",
      usage.context.used,
    ],
    [
      fr
        ? "Crédits en attente de confirmation"
        : "Unconfirmed credits reserved",
      usage.context.reserved,
    ],
  ] as const;
  return (
    <>
      <p>
        {fr
          ? "Une visite commence quand la page est visible dans un onglet, puis après 30 minutes d’inactivité. Un test correspond à une demande de lecture. Une personne peut utiliser plusieurs navigateurs."
          : "Visits start when the page becomes visible in a tab or after 30 minutes of inactivity. Each reading request counts as a test. One person may use multiple browsers."}
      </p>
      {usage.measured < usage.requests && (
        <p>
          {fr
            ? "Tests antérieurs sans résultat enregistré"
            : "Earlier tests without recorded outcomes"}{" "}
          · {format.format(usage.requests - usage.measured)}
        </p>
      )}
      <dl className="kpi-strip">
        {metrics.map(([name, count]) => (
          <div key={name} className="kpi-cell">
            <dt>{name}</dt>
            <dd className="mono" style={{ margin: 0, fontWeight: 700 }}>
              {format.format(count)}
            </dd>
          </div>
        ))}
      </dl>
      <p>
        {fr
          ? "Les appels à Context.dev partagent le budget mensuel de la veille. Quand le coût est inconnu, les crédits restent réservés. Le stockage PostgreSQL et les appels Bedrock sont comptés séparément."
          : "Context.dev calls share the monthly monitoring budget. Credits stay reserved when the cost is unknown. PostgreSQL storage and Bedrock calls are separate."}
      </p>
      {usage.distribution.length > 0 && (
        <details>
          <summary>{fr ? "Questions posées" : "Questions asked"}</summary>
          <ul>
            {usage.distribution.map(({ question, requests }) => (
              <li key={question}>
                {question === "custom"
                  ? fr
                    ? "Questions libres"
                    : "Custom questions"
                  : (labels[question] ?? question)}{" "}
                · <strong>{format.format(requests)}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
      {usage.topPages.length > 0 && (
        <details>
          <summary>
            {fr ? "Pages les plus demandées" : "Most requested pages"}
          </summary>
          <table style={{ width: "100%", textAlign: "left" }}>
            <thead>
              <tr>
                <th scope="col">
                  {fr
                    ? "Page sans paramètres"
                    : "Page without query parameters"}
                </th>
                <th scope="col">{fr ? "Tentatives" : "Attempts"}</th>
                <th scope="col">
                  {fr ? "Lectures complètes" : "Complete captures"}
                </th>
              </tr>
            </thead>
            <tbody>
              {usage.topPages.map((row) => (
                <tr key={row.url}>
                  <th scope="row" style={{ overflowWrap: "anywhere" }}>
                    <bdi>{row.url}</bdi>
                  </th>
                  <td>{format.format(row.attempts)}</td>
                  <td>{format.format(row.captures)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      <TokenUsage locale={locale} rows={usage.ai} />
    </>
  );
}

function TokenUsage({ locale, rows }: { locale: Locale; rows: Usage["ai"] }) {
  const fr = locale === "fr";
  const scopeLabels = {
    reading: "Before You Agree",
    monitoring: fr ? "Surveillance" : "Monitoring",
    admin: fr ? "Administration" : "Admin",
  };
  const format = new Intl.NumberFormat(locale);
  const reported = rows.reduce(
    (total, row) => total + BigInt(row.inputTokens) + BigInt(row.outputTokens),
    BigInt(0),
  );
  const partial = rows.some(
    (row) => row.missingInput > 0 || row.missingOutput > 0,
  );
  const known = rows.some(
    (row) => row.calls > row.missingInput || row.calls > row.missingOutput,
  );
  function count(tokens: string, calls: number, missing: number) {
    const value = missing === calls ? "—" : format.format(BigInt(tokens));
    return missing ? (
      <>
        {value}
        <br />
        <small>
          {format.format(missing)} {fr ? "sans mesure" : "unreported"}
        </small>
      </>
    ) : (
      value
    );
  }
  return (
    <>
      <h3>
        {fr
          ? "Tokens déclarés par les fournisseurs"
          : "Provider-reported tokens"}
      </h3>
      {!rows.length ? (
        <p>{fr ? "Aucun appel enregistré." : "No calls recorded."}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <p>
            {fr
              ? "Total déclaré pour toutes les fonctions"
              : "Reported total across all features"}{" "}
            · <strong>{known ? format.format(reported) : "—"}</strong>
            {partial && (fr ? " (données incomplètes)" : " (partial data)")}
          </p>
          <table style={{ width: "100%", textAlign: "left" }}>
            <thead>
              <tr>
                <th scope="col">{fr ? "Fonction" : "Feature"}</th>
                <th scope="col">
                  {fr ? "Fournisseur et modèle" : "Provider and model"}
                </th>
                <th scope="col">{fr ? "Appels" : "Calls"}</th>
                <th scope="col">{fr ? "Entrée" : "Input"}</th>
                <th scope="col">{fr ? "Sortie" : "Output"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={JSON.stringify([row.scope, row.provider, row.model])}>
                  <th scope="row">{scopeLabels[row.scope]}</th>
                  <td style={{ overflowWrap: "anywhere" }}>
                    {row.provider} · {row.model}
                  </td>
                  <td>{format.format(row.calls)}</td>
                  <td>{count(row.inputTokens, row.calls, row.missingInput)}</td>
                  <td>
                    {count(row.outputTokens, row.calls, row.missingOutput)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
