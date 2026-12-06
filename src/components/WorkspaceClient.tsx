"use client";

import Link from "next/link";
import { useState } from "react";
import type { LiveSubscription } from "@/application/runtime-state";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { PublicCatalogueCompany } from "@/data/catalogue";
import type { Locale } from "@/i18n/messages";

type TabKey = "overview" | "follow" | "companies" | "documents" | "changes" | "settings";

export function WorkspaceClient(props: {
  locale: Locale;
  email: string;
  initialSubscriptions: readonly LiveSubscription[];
  companies: readonly PublicCatalogueCompany[];
  initialKillSwitch: boolean;
}) {
  const isFr = props.locale === "fr";
  const [tab, setTab] = useState<TabKey>("overview");
  const [subs, setSubs] = useState<LiveSubscription[]>([...props.initialSubscriptions]);
  const [killSwitch] = useState(props.initialKillSwitch);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // In-dashboard Follow a Company state (never redirects to homepage!)
  const [domainQuery, setDomainQuery] = useState("openai.com");
  const [customUrl, setCustomUrl] = useState("");
  const [customTitle, setCustomTitle] = useState("");

  const matchedCompany = props.companies.find(
    (c) =>
      c.domain === domainQuery.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0],
  );

  async function followDocument(params: {
    companyName: string;
    domain: string;
    documentTitle: string;
    sourceUrl: string;
  }) {
    setErrorMsg(null);
    setFeedback(null);
    const res = await fetch("/api/app/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as { subscription?: LiveSubscription; error?: string };
    if (!res.ok || !data.subscription) {
      setErrorMsg(data.error ?? "Unable to activate monitor.");
      return;
    }
    setSubs((prev) => [data.subscription!, ...prev]);
    setFeedback(
      isFr
        ? `Suivi activé pour ${params.companyName} (${params.documentTitle}).`
        : `Monitoring activated for ${params.companyName} (${params.documentTitle}).`,
    );
    setTab("documents");
  }

  async function mutateSub(id: string, action: "renew" | "cancel" | "toggle_pause") {
    setErrorMsg(null);
    setFeedback(null);
    const res = await fetch("/api/app/subscriptions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    const data = (await res.json()) as { subscription?: LiveSubscription; error?: string };
    if (!res.ok || !data.subscription) {
      setErrorMsg(data.error ?? "Update failed.");
      return;
    }
    if (action === "cancel") {
      setSubs((prev) => prev.filter((s) => s.id !== id));
      setFeedback(isFr ? "Abonnement annulé." : "Subscription cancelled.");
    } else {
      setSubs((prev) => prev.map((s) => (s.id === id ? data.subscription! : s)));
      setFeedback(
        action === "renew"
          ? isFr
            ? "Abonnement renouvelé pour 30 jours."
            : "Subscription renewed for 30 days."
          : isFr
            ? "Statut du suivi mis à jour."
            : "Monitor status updated.",
      );
    }
  }

  const navItems: { key: TabKey; label: string }[] = [
    { key: "overview", label: isFr ? "Vue d'ensemble" : "Overview" },
    { key: "follow", label: isFr ? "+ Suivre une entreprise" : "+ Follow a company" },
    { key: "companies", label: isFr ? "Entreprises suivies" : "Followed companies" },
    { key: "documents", label: isFr ? "Documents surveillés" : "Monitored documents" },
    { key: "changes", label: isFr ? "Changements récents" : "Recent changes" },
    { key: "settings", label: isFr ? "Paramètres & Context.dev" : "Settings & Context.dev" },
  ];

  return (
    <div className="app-shell" lang={props.locale}>
      <aside className="app-sidebar" aria-label="Workspace navigation">
        <Link href={`/${props.locale}`} className="brand" style={{ padding: "0 8px" }}>
          <RadarLogo />
          <span>SilentDiff</span>
        </Link>

        <nav className="app-nav">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setTab(item.key);
                setFeedback(null);
                setErrorMsg(null);
              }}
              aria-current={tab === item.key ? "page" : undefined}
              style={{
                textAlign: "left",
                border: 0,
                background: tab === item.key ? "var(--accent-soft)" : "transparent",
                color: tab === item.key ? "var(--accent-text)" : "var(--text-secondary)",
                fontWeight: tab === item.key ? 600 : 500,
                padding: "9px 12px",
                borderRadius: 10,
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div style={{ marginTop: "auto", paddingTop: 14, borderTop: "1px solid var(--border-hairline)", fontSize: "0.8125rem", color: "var(--text-muted)" }}>
          <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 8 }}>
            {props.email}
          </div>
          <form method="post" action="/api/auth/logout">
            <button type="submit" className="btn-pill btn-outline" style={{ padding: "5px 12px", fontSize: "0.75rem" }}>
              {isFr ? "Déconnexion" : "Sign out"}
            </button>
          </form>
        </div>
      </aside>

      <div>
        <header className="app-topbar">
          <strong>{navItems.find((i) => i.key === tab)?.label}</strong>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <ThemeToggle locale={props.locale} />
            <button
              type="button"
              onClick={() => setTab("follow")}
              className="btn-pill btn-accent"
              style={{ padding: "7px 14px", fontSize: "0.8125rem" }}
            >
              {isFr ? "+ Suivre une entreprise" : "+ Follow a company"}
            </button>
          </div>
        </header>

        <main className="app-content">
          {killSwitch && (
            <div className="notice-inline is-err" style={{ marginBottom: 18 }}>
              {isFr
                ? "Le kill switch global a été activé par l'administrateur. L'ajout de nouveaux suivis est temporairement suspendu."
                : "Global kill switch is active by administrator. Adding new monitors is temporarily paused."}
            </div>
          )}
          {feedback && (
            <div className="notice-inline" style={{ marginBottom: 18 }}>
              {feedback}
            </div>
          )}
          {errorMsg && (
            <div className="notice-inline is-err" style={{ marginBottom: 18 }}>
              {errorMsg}
            </div>
          )}

          {tab === "overview" && (
            <div className="step-anim">
              <div className="kpi-strip">
                <div className="kpi-cell">
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                    {isFr ? "Documents surveillés" : "Monitored documents"}
                  </div>
                  <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>{subs.length}</div>
                </div>
                <div className="kpi-cell">
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                    {isFr ? "Actifs" : "Active"}
                  </div>
                  <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--accent-text)" }}>
                    {subs.filter((s) => s.status === "active").length}
                  </div>
                </div>
                <div className="kpi-cell">
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                    {isFr ? "Expire bientôt" : "Expiring soon"}
                  </div>
                  <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>
                    {subs.filter((s) => s.status === "expiring").length}
                  </div>
                </div>
                <div className="kpi-cell">
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                    {isFr ? "En pause" : "Paused"}
                  </div>
                  <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>
                    {subs.filter((s) => s.status === "paused").length}
                  </div>
                </div>
              </div>

              <h2 style={{ fontSize: "1.125rem", margin: "0 0 12px" }}>
                {isFr ? "Vos suivis récents" : "Your active monitors"}
              </h2>
              <div style={{ borderTop: "1px solid var(--border-default)" }}>
                {subs.map((s) => (
                  <div
                    key={s.id}
                    style={{
                      padding: "16px 0",
                      borderBottom: "1px solid var(--border-hairline)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <strong>
                        {s.companyName}, {s.documentTitle}
                      </strong>{" "}
                      <span
                        className={`badge ${
                          s.status === "active"
                            ? "badge-ok"
                            : s.status === "expiring"
                              ? "badge-warn"
                              : "badge-blue"
                        }`}
                      >
                        {s.status}
                      </span>
                      <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>
                        {s.sourceUrl} · {isFr ? "Fin" : "Ends"} {s.expiresAt}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <Link
                        href={`/${props.locale}/app/changes/northstar-pricing-v2`}
                        className="btn-pill btn-outline"
                        style={{ padding: "6px 12px", fontSize: "0.8125rem" }}
                      >
                        {isFr ? "Voir diff →" : "Inspect diff →"}
                      </Link>
                      <button
                        type="button"
                        onClick={() => mutateSub(s.id, "renew")}
                        className="btn-pill btn-accent"
                        style={{ padding: "6px 12px", fontSize: "0.8125rem" }}
                      >
                        {isFr ? "Renouveler +30j" : "Renew +30d"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* IN-DASHBOARD FOLLOW A COMPANY (never redirects to homepage!) */}
          {tab === "follow" && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 8px", fontSize: "1.25rem" }}>
                {isFr ? "Suivre une nouvelle entreprise ou URL" : "Follow a new company or document URL"}
              </h2>
              <p style={{ margin: "0 0 18px", color: "var(--text-secondary)", fontSize: "0.9375rem" }}>
                {isFr
                  ? "Choisissez une entreprise vérifiée ci-dessous ou saisissez une URL HTTPS officielle directement depuis votre espace."
                  : "Pick a verified company below or submit an official HTTPS document URL directly inside your workspace."}
              </p>

              <div className="brand-logo-row" style={{ justifyContent: "flex-start", marginBottom: 18 }}>
                {props.companies.map((c) => (
                  <button
                    key={c.slug}
                    type="button"
                    className="brand-pick"
                    onClick={() => setDomainQuery(c.domain)}
                  >
                    <img
                      src={c.logoUrl}
                      alt={c.name}
                      className={c.invertInDark ? "logo-invert-dark" : undefined}
                    />
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>

              <label htmlFor="dash-domain" style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
                {isFr ? "Domaine de l'entreprise" : "Company domain"}
              </label>
              <input
                id="dash-domain"
                type="text"
                value={domainQuery}
                onChange={(e) => setDomainQuery(e.target.value)}
                className="domain-input"
                style={{ marginBottom: 18 }}
              />

              {matchedCompany ? (
                <div style={{ borderTop: "1px solid var(--border-default)", marginBottom: 28 }}>
                  {matchedCompany.documents.map((doc) => (
                    <div
                      key={doc.id}
                      style={{
                        padding: "14px 0",
                        borderBottom: "1px solid var(--border-hairline)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <strong>{doc.title}</strong>
                        <div className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                          {doc.officialUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          followDocument({
                            companyName: matchedCompany.name,
                            domain: matchedCompany.domain,
                            documentTitle: doc.title,
                            sourceUrl: doc.officialUrl,
                          })
                        }
                        className="btn-pill btn-accent"
                        style={{ padding: "7px 14px", fontSize: "0.8125rem" }}
                      >
                        {isFr ? "+ Activer ce suivi" : "+ Start monitoring"}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="notice-inline" style={{ marginBottom: 24 }}>
                  {isFr
                    ? "Domaine absent du catalogue partagé : utilisez le formulaire URL directe ci-dessous (validé SSRF)."
                    : "Domain not yet in shared catalogue: submit a verified direct HTTPS URL below (SSRF validated)."}
                </div>
              )}

              <div style={{ paddingTop: 18, borderTop: "1px solid var(--border-default)" }}>
                <h3 style={{ margin: "0 0 10px", fontSize: "1rem" }}>
                  {isFr ? "Ou ajouter une URL HTTPS directe" : "Or add a direct HTTPS document URL"}
                </h3>
                <div style={{ display: "grid", gap: 10, maxWidth: 560 }}>
                  <input
                    type="text"
                    placeholder={isFr ? "Titre (ex. Conditions Stripe)" : "Document title (e.g. Stripe Terms)"}
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="domain-input"
                  />
                  <input
                    type="url"
                    placeholder="https://example.com/legal/terms"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    className="domain-input"
                  />
                  <button
                    type="button"
                    disabled={!customUrl.trim() || !customTitle.trim()}
                    onClick={() =>
                      followDocument({
                        companyName: domainQuery || "Custom",
                        domain: domainQuery || "custom",
                        documentTitle: customTitle,
                        sourceUrl: customUrl,
                      })
                    }
                    className="btn-pill btn-ink"
                    style={{ width: "fit-content" }}
                  >
                    {isFr ? "Valider et suivre cette URL" : "Validate and follow URL"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {(tab === "companies" || tab === "documents") && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 14px", fontSize: "1.125rem" }}>
                {tab === "companies"
                  ? isFr
                    ? "Entreprises disponibles & suivies"
                    : "Tracked & available companies"
                  : isFr
                    ? "Gérer vos documents surveillés"
                    : "Manage your monitored documents"}
              </h2>

              {tab === "companies" ? (
                <div style={{ borderTop: "1px solid var(--border-default)" }}>
                  {props.companies.map((c) => (
                    <div
                      key={c.slug}
                      style={{
                        padding: "16px 0",
                        borderBottom: "1px solid var(--border-hairline)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <img
                          src={c.logoUrl}
                          alt={c.name}
                          width={24}
                          height={24}
                          style={{ objectFit: "contain" }}
                          className={c.invertInDark ? "logo-invert-dark" : undefined}
                        />
                        <div>
                          <strong>{c.name}</strong>
                          <div className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                            {c.domain} · {c.documents.length} docs
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDomainQuery(c.domain);
                          setTab("follow");
                        }}
                        className="btn-pill btn-outline"
                        style={{ padding: "6px 14px", fontSize: "0.8125rem" }}
                      >
                        {isFr ? "Choisir des docs →" : "Pick docs →"}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ borderTop: "1px solid var(--border-default)" }}>
                  {subs.map((s) => (
                    <div
                      key={s.id}
                      style={{
                        padding: "16px 0",
                        borderBottom: "1px solid var(--border-hairline)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <strong>
                          {s.companyName}, {s.documentTitle}
                        </strong>{" "}
                        <span className="badge badge-blue">{s.status}</span>
                        <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>
                          {s.sourceUrl} · {s.expiresAt}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => mutateSub(s.id, "renew")}
                          className="btn-pill btn-accent"
                          style={{ padding: "6px 12px", fontSize: "0.8125rem" }}
                        >
                          {isFr ? "Renouveler +30j" : "Renew +30d"}
                        </button>
                        <button
                          type="button"
                          onClick={() => mutateSub(s.id, "toggle_pause")}
                          className="btn-pill btn-outline"
                          style={{ padding: "6px 12px", fontSize: "0.8125rem" }}
                        >
                          {s.status === "paused"
                            ? isFr
                              ? "Reprendre"
                              : "Resume"
                            : isFr
                              ? "Pause"
                              : "Pause"}
                        </button>
                        <button
                          type="button"
                          onClick={() => mutateSub(s.id, "cancel")}
                          className="btn-pill btn-outline"
                          style={{ padding: "6px 12px", fontSize: "0.8125rem" }}
                        >
                          {isFr ? "Désabonner" : "Unsubscribe"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "changes" && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 14px", fontSize: "1.125rem" }}>
                {isFr ? "Changements récents" : "Recent changes"}
              </h2>
              <div style={{ padding: "18px 0", borderTop: "1px solid var(--border-default)", borderBottom: "1px solid var(--border-hairline)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <strong>Northstar Cloud, Pricing &amp; Quotas</strong>{" "}
                  <span className="badge badge-warn">Simulation</span>
                  <div style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>
                    {isFr
                      ? "Tarif Starter passé de 9 $ à 19 $/siège et fin du report de crédits."
                      : "Starter seat price increased from $9 to $19 and 30-day credit rollover ended."}
                  </div>
                </div>
                <Link
                  href={`/${props.locale}/app/changes/northstar-pricing-v2`}
                  className="btn-pill btn-accent"
                  style={{ padding: "7px 14px", fontSize: "0.8125rem" }}
                >
                  {isFr ? "Ouvrir le comparateur →" : "Open diff viewer →"}
                </Link>
              </div>
            </div>
          )}

          {tab === "settings" && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 10px", fontSize: "1.125rem" }}>
                {isFr ? "Paramètres du compte & Context.dev" : "Account settings & Context.dev"}
              </h2>
              <p style={{ color: "var(--text-secondary)", margin: "0 0 16px" }}>
                {isFr
                  ? "Votre adresse vérifiée reçoit des alertes bilingues avec lien de désabonnement en un clic. Vous pouvez également connecter votre propre compte Context.dev."
                  : "Your verified email receives bilingual alerts with one-click unsubscribe. You can also connect your own Context.dev account."}
              </p>
              <Link href={`/${props.locale}/docs`} className="btn-pill btn-outline">
                {isFr ? "Documentation BYOK & Context.dev →" : "BYOK & Context.dev docs →"}
              </Link>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
