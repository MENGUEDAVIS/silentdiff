"use client";
import { Cameroon } from "./Cameroon";
import { AdminSuggestions } from "./AdminSuggestions";
import type { Coverage } from "@/data/cameroon";

import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { LibraryPanel } from "./LibraryPanel";
import type { LibraryDocument } from "@/db/library";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { requestApi, problemMessage } from "@/components/api";
import { categoryName, displayDate, statusName } from "@/i18n/workspace";
import type {
  AdminAccountRecord,
  AdminAnalyticsSnapshot,
  RuntimeAdminSettings,
  SharedMonitoredSource,
} from "@/application/runtime-state";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { RadarLogo } from "@/components/RadarLogo";
import { CompanyLogo } from "@/components/CompanyLogo";
import { savePendingLink } from "@/components/pending-link";
import { PopularSourcePicker } from "@/components/PopularSourcePicker";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { Locale } from "@/i18n/messages";

type AdminTab =
  "library" | "overview" | "sources" | "providers" | "settings" | "profile";

function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US").format(
    value,
  );
}

/**
 * Clean, deterministic SVG area/line trend chart (SSR-safe, zero hydration mismatch).
 */
function TrendChartCard(props: {
  title: string;
  subtitle: string;
  metricValue: string;
  labels: readonly string[];
  values: readonly number[];
  strokeColor: string;
  fillColor: string;
}) {
  const width = 420;
  const height = 148;
  const padX = 22;
  const padY = 18;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2 - 20;
  const maxVal = Math.max(1, ...props.values);
  const stepX =
    props.values.length > 1 ? innerW / (props.values.length - 1) : innerW;

  const points = props.values.map((v, idx) => {
    const x = padX + idx * stepX;
    const y = padY + innerH - (v / maxVal) * innerH;
    return { x, y, v };
  });

  const linePath = points
    .map(
      (p, idx) =>
        `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
    )
    .join(" ");

  const first = points[0];
  const last = points[points.length - 1];
  const areaPath =
    first && last
      ? `${linePath} L ${last.x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${first.x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : "";

  return (
    <div
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-default)",
        borderRadius: 14,
        padding: 18,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 10,
        }}
      >
        <div>
          <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>
            {props.title}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
            {props.subtitle}
          </div>
        </div>
        <div
          className="mono"
          style={{
            fontSize: "1.25rem",
            fontWeight: 700,
            color: props.strokeColor,
          }}
        >
          {props.metricValue}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: "100%", height: "auto", display: "block" }}
        role="img"
        aria-label={props.title}
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padY + innerH * ratio;
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="var(--border-hairline)"
              strokeDasharray="3 4"
            />
          );
        })}
        {areaPath ? <path d={areaPath} fill={props.fillColor} /> : null}
        {linePath ? (
          <path
            d={linePath}
            fill="none"
            stroke={props.strokeColor}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {points.map((p, idx) => (
          <g key={idx}>
            <circle cx={p.x} cy={p.y} r={3.5} fill={props.strokeColor} />
            <text
              x={p.x}
              y={height - 4}
              textAnchor="middle"
              fontSize="10"
              fill="var(--text-muted)"
            >
              {props.labels[idx] ?? ""}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function AdminConsoleClient(props: {
  locale: Locale;
  initialProfile: Omit<AdminAccountRecord, "passwordHash">;
  initialSettings: RuntimeAdminSettings;
  initialSharedSources: readonly SharedMonitoredSource[];
  initialAnalytics: AdminAnalyticsSnapshot;
  regional?: readonly Coverage[];
  regionalEnabled?: boolean;
  library?: readonly LibraryDocument[];
  readingOverview?: ReactNode;
  aiProvider: string;
  aiModel: string;
  automaticSummaries: boolean;
  hasContextKey: boolean;
  hasBedrockKey: boolean;
  demo: boolean;
  forcedStop: boolean;
}) {
  const isFr = props.locale === "fr";
  const [tab, setTab] = useState<AdminTab>("overview");
  const {
    initialProfile: profile,
    initialSettings: settings,
    initialSharedSources: sources,
    initialAnalytics: analytics,
  } = props;

  // Settings form state
  const [capInput, setCapInput] = useState(
    String(props.initialSettings.monthlyCreditCap),
  );
  const [monCapInput, setMonCapInput] = useState(
    String(props.initialSettings.maxActiveMonitors),
  );
  const [windowInput, setWindowInput] = useState(
    String(props.initialSettings.defaultWindowDays),
  );

  // Add shared source form (never pre-filled)
  const [newName, setNewName] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const [newDocTitle, setNewDocTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newCategory, setNewCategory] = useState<
    "pricing" | "tos" | "privacy" | "api"
  >("pricing");

  // Profile form state
  const [displayNameInput, setDisplayNameInput] = useState(
    props.initialProfile.displayName,
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [probeOutput, setProbeOutput] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = posting || refreshing;
  const router = useRouter();
  const [sourceFilter, setSourceFilter] = useState("");
  const url = "/api/admin/settings";
  const sourceResult = z.object({
    sharedSources: z.array(z.object({ id: z.string() })),
  });

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setPosting(true);
    setStatusMsg(null);
    setErrorMsg(null);
    setProbeOutput(null);
    try {
      await action();
    } catch (error) {
      setErrorMsg(problemMessage(error, props.locale));
    } finally {
      // The local stop flag can be committed even if the provider times out.
      startTransition(() => router.refresh());
      setPosting(false);
    }
  }

  const settingsPassword = useRef<HTMLInputElement>(null);
  function saveSettings(patch: Partial<RuntimeAdminSettings>) {
    if (busy) return;
    const field = settingsPassword.current;
    if (field && !field.value) {
      field.focus();
      setErrorMsg(
        isFr
          ? "Confirmez votre mot de passe pour modifier ces paramètres."
          : "Confirm your password to change these settings.",
      );
      return;
    }
    return perform(async () => {
      const password = field?.value;
      if (field) field.value = "";
      const { settings: effective } = await requestApi(
        url,
        z.object({
          settings: z.object({
            monthlyCreditCap: z.number(),
            maxActiveMonitors: z.number(),
            defaultWindowDays: z.number(),
            killSwitchActive: z.boolean(),
            allowPublicSignups: z.boolean(),
          }),
        }),
        "PATCH",
        { ...patch, currentPassword: password },
      );
      if (patch.monthlyCreditCap !== undefined) {
        setCapInput(String(effective.monthlyCreditCap));
        setMonCapInput(String(effective.maxActiveMonitors));
        setWindowInput(String(effective.defaultWindowDays));
      }
      const limited = Object.entries(patch).some(
        ([key, value]) => Reflect.get(effective, key) !== value,
      );
      setStatusMsg(
        limited
          ? isFr
            ? "Les limites de l’hébergement restent prioritaires. Les valeurs effectives sont affichées."
            : "Hosting limits still apply. The effective values are shown."
          : isFr
            ? "Paramètres enregistrés."
            : "Settings saved.",
      );
    });
  }

  function runProbe(
    action:
      "probe_context" | "probe_bedrock" | "probe_resend" | "run_monitor_cycle",
  ) {
    return perform(async () => {
      if (action === "run_monitor_cycle") {
        const { ok, summary } = await requestApi(
          url,
          z.object({
            ok: z.boolean(),
            summary: z.object({
              checked: z.number(),
              changesDetected: z.number(),
              preservedBaselines: z.number(),
              expiredSubscriptions: z.number(),
              skippedByKillSwitch: z.boolean(),
              errors: z.array(z.unknown()),
              delivery: z.object({ sent: z.number(), failed: z.number() }),
            }),
          }),
          "POST",
          { action },
        );
        const info = isFr
          ? `Pages vérifiées ${summary.checked} · changements ${summary.changesDetected} · captures incomplètes ${summary.preservedBaselines} · suivis expirés ${summary.expiredSubscriptions} · e-mails envoyés ${summary.delivery.sent} · échecs ${summary.errors.length + summary.delivery.failed}`
          : `Checks ${summary.checked} · changes ${summary.changesDetected} · incomplete captures ${summary.preservedBaselines} · expired monitors ${summary.expiredSubscriptions} · emails sent ${summary.delivery.sent} · failures ${summary.errors.length + summary.delivery.failed}`;
        if (ok) setProbeOutput(info);
        else
          setErrorMsg(
            (summary.skippedByKillSwitch
              ? isFr
                ? "Veille suspendue. "
                : "Monitoring paused. "
              : isFr
                ? "Cycle incomplet. "
                : "Incomplete cycle. ") + info,
          );
        return;
      }
      const result = await requestApi(
        url,
        z.object({ ok: z.boolean(), message: z.string() }),
        "POST",
        { action, locale: props.locale },
      );
      if (result.ok) setProbeOutput(result.message);
      else setErrorMsg(result.message);
    });
  }

  function importSources(urls: string[]) {
    return perform(async () => {
      const { inserted } = await requestApi(
        url,
        z.object({ inserted: z.number().int().nonnegative() }),
        "POST",
        { action: "import_popular_sources", urls },
      );
      setStatusMsg(
        isFr
          ? `${inserted} page(s) ajoutée(s) sur ${urls.length}. Les adresses existantes restent inchangées.`
          : `Added ${inserted} of ${urls.length} pages. Existing URLs were left unchanged.`,
      );
    });
  }

  function addSource() {
    return perform(async () => {
      await requestApi(url, sourceResult, "POST", {
        action: "add_source",
        name: newName,
        domain: newDomain,
        documentTitle: newDocTitle,
        sourceUrl: newUrl,
        category: newCategory,
      });
      setNewName("");
      setNewDomain("");
      setNewDocTitle("");
      setNewUrl("");
      setStatusMsg(
        isFr
          ? "Source enregistrée. Le suivi démarre à la première souscription."
          : "Source saved. Monitoring starts with the first subscription.",
      );
    });
  }

  function toggleSource(source: SharedMonitoredSource) {
    return perform(async () => {
      await requestApi(url, sourceResult, "POST", {
        action: "toggle_source",
        sourceId: source.id,
        paused: !source.pausedByAdmin,
      });
      setStatusMsg(
        isFr ? "État de la source mis à jour." : "Source status updated.",
      );
    });
  }

  function saveAdminProfile() {
    return perform(async () => {
      if (
        newPassword &&
        (newPassword.length < 10 || newPassword.length > 128)
      ) {
        setErrorMsg(
          isFr
            ? "Le mot de passe doit contenir entre 10 et 128 caractères."
            : "Use 10 to 128 characters for the password.",
        );
        return;
      }
      await requestApi(
        "/api/admin/profile",
        z.object({ profile: z.object({ id: z.string() }) }),
        "PATCH",
        {
          displayName: displayNameInput,
          ...(newPassword ? { currentPassword, newPassword } : {}),
        },
      );
      setCurrentPassword("");
      setNewPassword("");
      setStatusMsg(
        isFr
          ? "Profil administrateur mis à jour."
          : "Administrator profile updated.",
      );
    });
  }

  const tabs: { key: AdminTab; label: string }[] = [
    {
      key: "overview",
      label: isFr ? "Vue d'ensemble & Courbes" : "Overview & Trends",
    },
    { key: "sources", label: isFr ? "Sources mutualisées" : "Shared Sources" },
    { key: "library", label: isFr ? "Bibliothèque" : "Library" },
    { key: "providers", label: isFr ? "Fournisseurs & IA" : "Providers & AI" },
    {
      key: "settings",
      label: isFr ? "Paramètres d'instance" : "Instance Settings",
    },
    { key: "profile", label: isFr ? "Profil Admin" : "Admin Profile" },
  ];

  useEffect(() => {
    const active = tabs.find((t) => t.key === tab);
    if (active) {
      document.title = `${active.label} | SilentDiff Admin`;
    }
  }, [tab, isFr]);

  return (
    <div className="app-shell" lang={props.locale}>
      <aside className="app-sidebar" aria-label="Admin navigation">
        <div className="brand" style={{ padding: "0 8px" }}>
          <RadarLogo />
          <span>Control Center</span>
        </div>

        <ResponsiveNavigation locale={props.locale}>
          <nav className="app-nav">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setTab(t.key);
                  setStatusMsg(null);
                  setErrorMsg(null);
                }}
                aria-current={tab === t.key ? "page" : undefined}
                style={{
                  textAlign: "left",
                  border: 0,
                  background:
                    tab === t.key ? "var(--accent-soft)" : "transparent",
                  color:
                    tab === t.key
                      ? "var(--accent-text)"
                      : "var(--text-secondary)",
                  fontWeight: tab === t.key ? 600 : 500,
                  padding: "9px 12px",
                  borderRadius: 10,
                  cursor: "pointer",
                }}
              >
                {t.label}
              </button>
            ))}
          </nav>

          <div
            style={{
              marginTop: "auto",
              paddingTop: 14,
              borderTop: "1px solid var(--border-hairline)",
              fontSize: "0.8125rem",
            }}
          >
            <span className="badge badge-warn" style={{ marginBottom: 6 }}>
              table: admins
            </span>
            <div style={{ fontWeight: 600 }}>{profile.displayName}</div>
            <div style={{ color: "var(--text-muted)", marginBottom: 10 }}>
              {profile.email}
            </div>
            <form
              method="post"
              action="/api/auth/logout"
              onSubmit={() => savePendingLink(null)}
            >
              <input type="hidden" name="locale" value={props.locale} />
              <button
                type="submit"
                className="btn-pill btn-outline"
                style={{ padding: "5px 12px", fontSize: "0.75rem" }}
              >
                {isFr ? "Déconnexion" : "Sign out"}
              </button>
            </form>
          </div>
        </ResponsiveNavigation>
      </aside>

      <div>
        <header className="app-topbar">
          <strong>{tabs.find((t) => t.key === tab)?.label}</strong>
          <div
            className="workspace-topbar-actions"
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <ThemeToggle locale={props.locale} />
            <span
              className={`badge ${settings.killSwitchActive ? "badge-err" : "badge-ok"}`}
            >
              {props.demo
                ? "Simulation"
                : settings.killSwitchActive
                  ? isFr
                    ? "Arrêt global activé"
                    : "Global stop enabled"
                  : isFr
                    ? "Veille autorisée"
                    : "Monitoring allowed"}
            </span>
          </div>
        </header>

        <main className="app-content">
          {statusMsg && (
            <div
              role="status"
              className="notice-inline"
              style={{ marginBottom: 18 }}
            >
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div
              role="alert"
              className="notice-inline is-err"
              style={{ marginBottom: 18 }}
            >
              {errorMsg}
            </div>
          )}

          {tab === "overview" && (
            <div className="step-anim">
              <div className="kpi-strip">
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isFr ? "Utilisateurs inscrits" : "Registered Users"}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: "1.375rem", fontWeight: 700 }}
                  >
                    {formatNumber(analytics.totalUsers, props.locale)}
                  </div>
                </div>
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isFr ? "Sources enregistrées" : "Registered sources"}
                  </div>
                  <div
                    className="mono"
                    style={{
                      fontSize: "1.375rem",
                      fontWeight: 700,
                      color: "var(--accent-text)",
                    }}
                  >
                    {formatNumber(analytics.uniqueSharedSources, props.locale)}
                  </div>
                </div>
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isFr ? "Plafond crédits / mois" : "Monthly Credit Cap"}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: "1.375rem", fontWeight: 700 }}
                  >
                    {formatNumber(settings.monthlyCreditCap, props.locale)}
                  </div>
                </div>
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isFr
                      ? "Fournisseur IA configuré"
                      : "Configured AI provider"}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: "1.0625rem", fontWeight: 700 }}
                  >
                    {props.aiProvider}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}
                  >
                    {props.aiModel}
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: "var(--accent-soft)",
                  border: "1px solid var(--accent-border)",
                  borderRadius: 12,
                  padding: "14px 16px",
                  marginBottom: 22,
                  fontSize: "0.875rem",
                }}
              >
                {isFr
                  ? `Une même page peut servir à plusieurs abonnés. ${analytics.totalActiveSubscriptions} abonnements actifs et ${analytics.uniqueSharedSources} sources enregistrées.`
                  : `Subscribers can share the same page. ${analytics.totalActiveSubscriptions} active subscriptions and ${analytics.uniqueSharedSources} registered sources.`}
              </div>

              {props.readingOverview}

              <div
                style={{
                  display: "flex",
                  gap: 10,
                  flexWrap: "wrap",
                  marginBottom: 18,
                }}
              >
                <button
                  type="button"
                  disabled={busy || props.demo}
                  onClick={() => runProbe("run_monitor_cycle")}
                  className="btn-pill btn-accent"
                  style={{ padding: "8px 14px", fontSize: "0.8125rem" }}
                >
                  {isFr
                    ? "Lancer un cycle de surveillance"
                    : "Run monitor cycle now"}
                </button>
                <button
                  type="button"
                  disabled={busy || props.demo || settings.killSwitchActive}
                  onClick={() => runProbe("probe_resend")}
                  className="btn-pill btn-outline"
                  style={{ padding: "8px 14px", fontSize: "0.8125rem" }}
                >
                  {isFr ? "Vérifier Resend (emails)" : "Verify Resend (emails)"}
                </button>
                <button
                  type="button"
                  disabled={busy || props.demo || settings.killSwitchActive}
                  onClick={() => runProbe("probe_context")}
                  className="btn-pill btn-outline"
                  style={{ padding: "8px 14px", fontSize: "0.8125rem" }}
                >
                  {isFr
                    ? "Vérifier Context.dev (0 crédit)"
                    : "Verify Context.dev (0 credits)"}
                </button>
              </div>
              {probeOutput && (
                <div
                  role="status"
                  className="notice-inline mono"
                  style={{ whiteSpace: "pre-wrap", marginBottom: 18 }}
                >
                  {probeOutput}
                </div>
              )}

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
                  gap: 16,
                }}
              >
                <TrendChartCard
                  title={
                    isFr
                      ? "Inscriptions utilisateurs (7j)"
                      : "User Signups (7d)"
                  }
                  subtitle={isFr ? "Total des comptes" : "Total accounts"}
                  metricValue={formatNumber(analytics.totalUsers, props.locale)}
                  labels={analytics.trendLabels}
                  values={analytics.signupsSeries}
                  strokeColor="var(--accent)"
                  fillColor="rgba(29, 91, 255, 0.12)"
                />
                <TrendChartCard
                  title={
                    isFr
                      ? "Sources enregistrées (7 j)"
                      : "Registered sources (7d)"
                  }
                  subtitle={
                    isFr
                      ? "Dédupliquées par URL canonique"
                      : "Deduplicated by canonical URL"
                  }
                  metricValue={formatNumber(
                    analytics.uniqueSharedSources,
                    props.locale,
                  )}
                  labels={analytics.trendLabels}
                  values={analytics.uniqueSourcesSeries}
                  strokeColor="#059669"
                  fillColor="rgba(5, 150, 105, 0.12)"
                />
                <TrendChartCard
                  title={
                    isFr
                      ? "Crédits consommés ou réservés"
                      : "Used or reserved credits"
                  }
                  subtitle={
                    isFr
                      ? `Plafond : ${formatNumber(settings.monthlyCreditCap, props.locale)} / mois`
                      : `Cap: ${formatNumber(settings.monthlyCreditCap, props.locale)} / mo`
                  }
                  metricValue={formatNumber(
                    analytics.creditsUsedThisMonth,
                    props.locale,
                  )}
                  labels={analytics.trendLabels}
                  values={analytics.creditsSeries}
                  strokeColor="#d97706"
                  fillColor="rgba(217, 119, 6, 0.12)"
                />
              </div>
            </div>
          )}

          {tab === "library" && (
            <>
              <Cameroon
                admin
                locale={props.locale}
                items={props.regional ?? []}
                demo={props.demo}
                stopped={
                  !props.regionalEnabled ||
                  !props.hasContextKey ||
                  props.forcedStop ||
                  settings.killSwitchActive
                }
              />
              {!props.demo && <AdminSuggestions locale={props.locale} />}
              <LibraryPanel
                items={props.library ?? []}
                locale={props.locale}
                busy={busy}
                stopped={settings.killSwitchActive || props.forcedStop}
                change={(id, operation) =>
                  perform(async () => {
                    await requestApi(
                      url,
                      z.object({ ok: z.literal(true) }),
                      "POST",
                      { action: "library", id, operation },
                    );
                    setStatusMsg(
                      operation === "refresh"
                        ? isFr
                          ? "Vérification prévue au prochain cycle."
                          : "Check queued for the next cycle."
                        : isFr
                          ? "Surveillance interne mise à jour."
                          : "Library monitoring updated.",
                    );
                  })
                }
              />
            </>
          )}
          {tab === "sources" && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 6px", fontSize: "1.125rem" }}>
                {isFr ? "Sources mutualisées en base" : "Shared Global Sources"}
              </h2>
              <p
                style={{
                  margin: "0 0 18px",
                  color: "var(--text-secondary)",
                  fontSize: "0.875rem",
                }}
              >
                {isFr
                  ? "Le compteur indique les abonnements actifs. Chaque abonné choisit séparément de recevoir les e-mails."
                  : "Counts include active subscriptions. Each subscriber chooses whether to receive emails."}
              </p>
              <PopularSourcePicker
                locale={props.locale}
                busy={busy}
                existing={new Set(sources.map((source) => source.sourceUrl))}
                onImport={importSources}
              />

              <div
                style={{
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-default)",
                  borderRadius: 12,
                  padding: 16,
                  marginBottom: 22,
                }}
              >
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: "0.9375rem",
                    marginBottom: 10,
                  }}
                >
                  {isFr
                    ? "Enregistrer une page publique"
                    : "Register a public page"}
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fit, minmax(min(100%, 210px), 1fr))",
                    gap: 10,
                  }}
                >
                  <input
                    placeholder={
                      isFr ? "Entreprise (ex. Linear)" : "Company (e.g. Linear)"
                    }
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="domain-input"
                  />
                  <input
                    placeholder={
                      isFr
                        ? "Domaine (ex. linear.app)"
                        : "Domain (e.g. linear.app)"
                    }
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                    className="domain-input"
                  />
                  <input
                    placeholder={
                      isFr ? "Document (ex. Tarifs)" : "Document (e.g. Pricing)"
                    }
                    value={newDocTitle}
                    onChange={(e) => setNewDocTitle(e.target.value)}
                    className="domain-input"
                  />
                  <input
                    placeholder="https://linear.app/pricing"
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                    className="domain-input"
                  />
                  <select
                    aria-label={
                      isFr ? "Catégorie de la source" : "Source category"
                    }
                    value={newCategory}
                    onChange={(e) =>
                      setNewCategory(
                        e.target.value as "pricing" | "tos" | "privacy" | "api",
                      )
                    }
                    className="domain-input"
                  >
                    <option value="pricing">
                      {isFr ? "Tarifs" : "Pricing"}
                    </option>
                    <option value="tos">
                      {isFr ? "Conditions (CGU)" : "Terms of Service"}
                    </option>
                    <option value="privacy">
                      {isFr ? "Confidentialité" : "Privacy Policy"}
                    </option>
                    <option value="api">API</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={
                    busy ||
                    !newDomain.trim() ||
                    !newName.trim() ||
                    !newUrl.trim() ||
                    !newDocTitle.trim()
                  }
                  onClick={addSource}
                  className="btn-pill btn-accent"
                  style={{ marginTop: 12 }}
                >
                  {isFr ? "+ Ajouter cette source" : "+ Add shared source"}
                </button>
              </div>

              <div style={{ marginBottom: 14 }}>
                <input
                  type="search"
                  aria-label={isFr ? "Filtrer les sources" : "Filter sources"}
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  placeholder={
                    isFr
                      ? "Filtrer par entreprise, document ou adresse…"
                      : "Filter by company, document or URL…"
                  }
                  className="domain-input"
                  style={{ maxWidth: 360 }}
                />
              </div>

              <div style={{ borderTop: "1px solid var(--border-default)" }}>
                {sources
                  .filter((s) => {
                    const q = sourceFilter.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      s.companyName.toLowerCase().includes(q) ||
                      s.documentTitle.toLowerCase().includes(q) ||
                      s.sourceUrl.toLowerCase().includes(q)
                    );
                  })
                  .map((s) => (
                    <div
                      key={s.id}
                      style={{
                        padding: "13px 0",
                        borderBottom: "1px solid var(--border-hairline)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <CompanyLogo icon={s} name={s.companyName} />
                        <div>
                          <strong>
                            {s.companyName} · {s.documentTitle}
                          </strong>{" "}
                          <span className="badge badge-blue">
                            {categoryName(s.category, props.locale)}
                          </span>{" "}
                          <span
                            className={`badge ${s.status === "active" && !s.pausedByAdmin && !settings.killSwitchActive && s.monitorState !== "not_configured" && s.monitorState !== "failed" ? "badge-ok" : "badge-warn"}`}
                          >
                            {s.monitorState === "failed"
                              ? isFr
                                ? "État à vérifier"
                                : "Status unconfirmed"
                              : s.monitorState === "not_configured"
                                ? isFr
                                  ? "Sans moniteur"
                                  : "No monitor"
                                : statusName(s.status, props.locale)}
                            {s.pausedByAdmin &&
                              (isFr
                                ? " · Pause demandée"
                                : " · Pause requested")}
                          </span>
                          <div
                            className="mono"
                            style={{
                              fontSize: "0.75rem",
                              color: "var(--text-muted)",
                            }}
                          >
                            {s.sourceUrl} ·{" "}
                            {isFr ? "Dernière vérification" : "Last check"} ·{" "}
                            {displayDate(s.lastCheckedAt, props.locale)}
                            {s.monitorState === "scheduled" && (
                              <div>
                                {isFr
                                  ? "Vérification planifiée par SilentDiff"
                                  : "Scheduled by SilentDiff"}
                                {s.contextSignal && s.contextCheckedAt && (
                                  <>
                                    {" "}
                                    ·{" "}
                                    {isFr
                                      ? "Dernier signal Context.dev"
                                      : "Last Context.dev signal"}{" "}
                                    (
                                    {displayDate(
                                      s.contextCheckedAt,
                                      props.locale,
                                    )}
                                    ) ·{" "}
                                    {s.contextSignal === "new"
                                      ? isFr
                                        ? "première lecture"
                                        : "first check"
                                      : s.contextSignal === "changed"
                                        ? isFr
                                          ? "écart à vérifier"
                                          : "difference reported"
                                        : isFr
                                          ? "identique"
                                          : "unchanged"}
                                    {s.contextAdded != null &&
                                      s.contextRemoved != null &&
                                      ` (+${s.contextAdded} / −${s.contextRemoved})`}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <span
                          className="mono"
                          style={{ fontSize: "0.8125rem", fontWeight: 600 }}
                        >
                          {formatNumber(s.subscriberCount, props.locale)}{" "}
                          {isFr ? "abonné(s)" : "subscriber(s)"}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleSource(s)}
                          className="btn-pill btn-outline"
                          style={{ padding: "5px 12px", fontSize: "0.75rem" }}
                        >
                          {!s.pausedByAdmin
                            ? isFr
                              ? "Mettre en pause"
                              : "Pause"
                            : isFr
                              ? "Lever la pause"
                              : "Lift pause"}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {tab === "providers" && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 8px", fontSize: "1.125rem" }}>
                {isFr
                  ? "Santé des fournisseurs (Context.dev & IA)"
                  : "Provider Health (Context.dev & AI)"}
              </h2>
              <p
                style={{
                  margin: "0 0 18px",
                  color: "var(--text-secondary)",
                  fontSize: "0.875rem",
                }}
              >
                {isFr
                  ? "Ces intégrations sont gérées exclusivement côté administrateur et jamais exposées dans le tableau de bord utilisateur."
                  : "These integrations are operator-only and never exposed in the standard user workspace."}
              </p>

              <div className="kpi-strip" style={{ marginBottom: 20 }}>
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    Context.dev API
                  </div>
                  <span
                    className={`badge ${props.hasContextKey ? "badge-ok" : "badge-warn"}`}
                  >
                    {props.hasContextKey
                      ? isFr
                        ? "Clé configurée"
                        : "Key configured"
                      : isFr
                        ? "Non configuré"
                        : "Not configured"}
                  </span>
                </div>
                <div className="kpi-cell">
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    AWS Bedrock
                  </div>
                  <span
                    className={`badge ${props.hasBedrockKey ? "badge-ok" : "badge-warn"}`}
                  >
                    {props.hasBedrockKey
                      ? isFr
                        ? "Clé configurée"
                        : "Key configured"
                      : isFr
                        ? "Clé absente"
                        : "Missing key"}
                  </span>
                  <div style={{ fontSize: "0.8125rem", marginTop: 6 }}>
                    {props.aiProvider !== "bedrock" ? (
                      isFr ? (
                        "Bedrock n’est pas sélectionné."
                      ) : (
                        "Bedrock is not selected."
                      )
                    ) : (
                      <>
                        {props.aiModel} ·{" "}
                        {props.automaticSummaries && props.hasBedrockKey
                          ? isFr
                            ? "Résumés automatiques activés"
                            : "Automatic summaries on"
                          : isFr
                            ? "Résumés automatiques désactivés"
                            : "Automatic summaries off"}
                        {!props.automaticSummaries && (
                          <div>
                            {isFr
                              ? "Pour tester, définissez ENABLE_AI_EXPLAINER=true puis redéployez."
                              : "To test, set ENABLE_AI_EXPLAINER=true and redeploy."}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  gap: 12,
                  flexWrap: "wrap",
                  marginBottom: 18,
                }}
              >
                <button
                  type="button"
                  disabled={busy || props.demo || settings.killSwitchActive}
                  onClick={() => runProbe("probe_context")}
                  className="btn-pill btn-accent"
                >
                  {isFr
                    ? "Tester Context.dev (0 crédit)"
                    : "Test Context.dev live (0 credits)"}
                </button>
                <button
                  type="button"
                  disabled={
                    busy ||
                    props.demo ||
                    settings.killSwitchActive ||
                    !props.hasBedrockKey ||
                    !props.automaticSummaries ||
                    props.aiProvider !== "bedrock"
                  }
                  onClick={() => runProbe("probe_bedrock")}
                  className="btn-pill btn-ink"
                >
                  {isFr
                    ? "Tester Bedrock (appel facturable)"
                    : "Test Bedrock (billable call)"}
                </button>
                <button
                  type="button"
                  disabled={busy || props.demo || settings.killSwitchActive}
                  onClick={() => runProbe("probe_resend")}
                  className="btn-pill btn-outline"
                >
                  {isFr
                    ? "Tester Resend (domaine & clé)"
                    : "Test Resend (domain & key)"}
                </button>
                <button
                  type="button"
                  disabled={busy || props.demo}
                  onClick={() => runProbe("run_monitor_cycle")}
                  className="btn-pill btn-outline"
                >
                  {isFr ? "Exécuter cycle de veille" : "Run monitor cycle"}
                </button>
              </div>
              {probeOutput && (
                <div
                  role="status"
                  className="notice-inline mono"
                  style={{ whiteSpace: "pre-wrap" }}
                >
                  {probeOutput}
                </div>
              )}
            </div>
          )}

          {tab === "settings" && (
            <div className="step-anim">
              <h2 style={{ fontSize: "1.125rem", margin: "0 0 14px" }}>
                {isFr
                  ? "Paramètres globaux de l'instance"
                  : "Global Instance Settings"}
              </h2>
              <p>
                {isFr
                  ? "L’arrêt global suspend la découverte, les vérifications et les activations. Le serveur redemande la pause des suivis non confirmés. Les échéances et les e-mails de compte restent traités."
                  : "The global stop suspends discovery, checks and activations. The server retries unconfirmed pauses. Expiration dates and account emails are still processed."}
              </p>
              {props.forcedStop && (
                <div className="notice-inline">
                  {isFr
                    ? "L’hébergement impose l’arrêt global."
                    : "Hosting settings enforce the global stop."}
                </div>
              )}
              <div style={{ display: "grid", gap: 16, maxWidth: 500 }}>
                <div>
                  <label
                    htmlFor="credit-cap"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr
                      ? "Plafond mensuel de crédits Context.dev"
                      : "Context.dev Monthly Credit Cap"}
                  </label>
                  <input
                    id="credit-cap"
                    min={0}
                    type="number"
                    value={capInput}
                    onChange={(e) => setCapInput(e.target.value)}
                    className="domain-input"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mon-cap"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr
                      ? "Plafond de moniteurs actifs simultanés"
                      : "Max Simultaneous Active Monitors"}
                  </label>
                  <input
                    id="mon-cap"
                    min={1}
                    type="number"
                    value={monCapInput}
                    onChange={(e) => setMonCapInput(e.target.value)}
                    className="domain-input"
                  />
                </div>
                <div>
                  <label
                    htmlFor="win-days"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr
                      ? "Durée d'un suivi utilisateur (jours, 7-90)"
                      : "Default User Monitoring Window (days, 7-90)"}
                  </label>
                  <input
                    id="win-days"
                    type="number"
                    min={7}
                    max={90}
                    value={windowInput}
                    onChange={(e) => setWindowInput(e.target.value)}
                    className="domain-input"
                  />
                </div>

                {!props.demo && (
                  <label>
                    {isFr
                      ? "Mot de passe actuel pour chaque modification"
                      : "Current password for each change"}
                    <input
                      className="domain-input"
                      ref={settingsPassword}
                      type="password"
                      autoComplete="current-password"
                      disabled={busy}
                    />
                  </label>
                )}
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    fontSize: "0.9375rem",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={settings.allowPublicSignups}
                    onChange={(e) =>
                      saveSettings({ allowPublicSignups: e.target.checked })
                    }
                  />
                  <span>
                    {isFr
                      ? "Autoriser les nouvelles inscriptions utilisateurs"
                      : "Allow new public user registrations"}
                  </span>
                </label>

                <div
                  style={{
                    display: "flex",
                    gap: 10,
                    flexWrap: "wrap",
                    paddingTop: 6,
                  }}
                >
                  <button
                    type="button"
                    disabled={busy || !capInput || !monCapInput || !windowInput}
                    onClick={() =>
                      saveSettings({
                        monthlyCreditCap: Number(capInput),
                        maxActiveMonitors: Number(monCapInput),
                        defaultWindowDays: Number(windowInput),
                      })
                    }
                    className="btn-pill btn-accent"
                  >
                    {isFr ? "Enregistrer les paramètres" : "Save settings"}
                  </button>
                  <button
                    type="button"
                    disabled={busy || props.forcedStop}
                    onClick={() =>
                      saveSettings({
                        killSwitchActive: !settings.killSwitchActive,
                      })
                    }
                    className="btn-pill btn-outline"
                  >
                    {settings.killSwitchActive
                      ? isFr
                        ? "Lever l’arrêt global"
                        : "Lift global stop"
                      : isFr
                        ? "Activer l’arrêt global"
                        : "Stop all monitoring"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === "profile" && (
            <div className="step-anim" style={{ maxWidth: 480 }}>
              <h2 style={{ fontSize: "1.125rem", margin: "0 0 8px" }}>
                {isFr ? "Profil Administrateur" : "Administrator Profile"}
              </h2>
              <p
                style={{
                  color: "var(--text-secondary)",
                  fontSize: "0.875rem",
                  margin: "0 0 18px",
                }}
              >
                {isFr
                  ? "Ces réglages concernent uniquement votre compte administrateur."
                  : "These settings only apply to your administrator account."}
              </p>

              <div style={{ display: "grid", gap: 14 }}>
                <div>
                  <label
                    htmlFor="adm-email-ro"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    Email
                  </label>
                  <input
                    id="adm-email-ro"
                    type="email"
                    value={profile.email}
                    disabled
                    className="domain-input"
                  />
                </div>
                <div>
                  <label
                    htmlFor="adm-name"
                    style={{
                      display: "block",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      marginBottom: 4,
                    }}
                  >
                    {isFr ? "Nom d'affichage" : "Display name"}
                  </label>
                  <input
                    id="adm-name"
                    type="text"
                    maxLength={80}
                    value={displayNameInput}
                    onChange={(e) => setDisplayNameInput(e.target.value)}
                    className="domain-input"
                  />
                </div>

                <div
                  style={{
                    borderTop: "1px solid var(--border-hairline)",
                    paddingTop: 14,
                  }}
                >
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: "0.9375rem",
                      marginBottom: 10,
                    }}
                  >
                    {isFr
                      ? "Changer le mot de passe administrateur"
                      : "Change administrator password"}
                  </div>
                  <div style={{ display: "grid", gap: 10 }}>
                    <input
                      type="password"
                      placeholder={
                        isFr ? "Mot de passe actuel" : "Current password"
                      }
                      autoComplete="current-password"
                      maxLength={128}
                      aria-label={
                        isFr ? "Mot de passe actuel" : "Current password"
                      }
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="domain-input"
                    />
                    <input
                      type="password"
                      placeholder={
                        isFr
                          ? "Nouveau mot de passe (min. 10 caractères)"
                          : "New password (min. 10 chars)"
                      }
                      autoComplete="new-password"
                      minLength={10}
                      maxLength={128}
                      aria-label={
                        isFr ? "Nouveau mot de passe" : "New password"
                      }
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="domain-input"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={saveAdminProfile}
                  className="btn-pill btn-accent"
                  style={{ width: "fit-content" }}
                >
                  {isFr ? "Mettre à jour mon profil" : "Update profile"}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
