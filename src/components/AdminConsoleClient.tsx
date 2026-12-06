"use client";

import Link from "next/link";
import { useState } from "react";
import type { RuntimeAdminSettings } from "@/application/runtime-state";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { PublicCatalogueCompany } from "@/data/catalogue";
import type { Locale } from "@/i18n/messages";

type AdminTab = "ops" | "monitors" | "sources" | "providers";

export function AdminConsoleClient(props: {
  locale: Locale;
  email: string;
  initialSettings: RuntimeAdminSettings;
  initialCompanies: readonly PublicCatalogueCompany[];
  aiProvider: string;
  aiModel: string;
  hasContextKey: boolean;
  hasBedrockKey: boolean;
}) {
  const isFr = props.locale === "fr";
  const [tab, setTab] = useState<AdminTab>("ops");
  const [settings, setSettings] = useState<RuntimeAdminSettings>(props.initialSettings);
  const [companies, setCompanies] = useState<PublicCatalogueCompany[]>([...props.initialCompanies]);
  const [capInput, setCapInput] = useState(String(props.initialSettings.monthlyCreditCap));
  const [monCapInput, setMonCapInput] = useState(String(props.initialSettings.maxActiveMonitors));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [probeOutput, setProbeOutput] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add new source form
  const [newName, setNewName] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const [newDocTitle, setNewDocTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");

  async function saveSettings(patch: Partial<RuntimeAdminSettings>) {
    setBusy(true);
    setStatusMsg(null);
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { settings?: RuntimeAdminSettings; error?: string };
    setBusy(false);
    if (res.ok && data.settings) {
      setSettings(data.settings);
      setStatusMsg(
        isFr
          ? "Paramètres globaux enregistrés et appliqués en temps réel."
          : "Global settings saved and enforced live across the application.",
      );
    } else {
      setStatusMsg(data.error ?? "Failed to update settings.");
    }
  }

  async function runProbe(action: "probe_context" | "probe_bedrock") {
    setBusy(true);
    setProbeOutput(isFr ? "Test en cours..." : "Running live check...");
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = (await res.json()) as { ok?: boolean; message?: string };
    setBusy(false);
    setProbeOutput(data.message ?? "Completed.");
  }

  async function addSource() {
    setBusy(true);
    setStatusMsg(null);
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_source",
        name: newName,
        domain: newDomain,
        documentTitle: newDocTitle,
        sourceUrl: newUrl,
        category: "pricing",
      }),
    });
    const data = (await res.json()) as { companies?: PublicCatalogueCompany[]; error?: string };
    setBusy(false);
    if (res.ok && data.companies) {
      setCompanies(data.companies);
      setNewName("");
      setNewDomain("");
      setNewDocTitle("");
      setNewUrl("");
      setStatusMsg(isFr ? "Source vérifiée et ajoutée au registre global." : "Verified source added to global registry.");
    } else {
      setStatusMsg(data.error ?? "Failed to add source.");
    }
  }

  const tabs: { key: AdminTab; label: string }[] = [
    { key: "ops", label: isFr ? "Opérations & Crédits" : "Operations & Credits" },
    { key: "monitors", label: isFr ? "Moniteurs globaux" : "Global Monitors" },
    { key: "sources", label: isFr ? "Registre des sources" : "Source Registry" },
    { key: "providers", label: "Context.dev & Bedrock" },
  ];

  return (
    <div className="app-shell" lang={props.locale}>
      <aside className="app-sidebar" aria-label="Admin navigation">
        <div className="brand" style={{ padding: "0 8px" }}>
          <RadarLogo />
          <span>Control Center</span>
        </div>

        <nav className="app-nav">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setStatusMsg(null);
              }}
              aria-current={tab === t.key ? "page" : undefined}
              style={{
                textAlign: "left",
                border: 0,
                background: tab === t.key ? "var(--accent-soft)" : "transparent",
                color: tab === t.key ? "var(--accent-text)" : "var(--text-secondary)",
                fontWeight: tab === t.key ? 600 : 500,
                padding: "9px 12px",
                borderRadius: 10,
                cursor: "pointer",
              }}
            >
              {t.label}
            </button>
          ))}
          <Link href={`/${props.locale}/app`} style={{ marginTop: 10 }}>
            {isFr ? "← Vue utilisateur" : "← User workspace"}
          </Link>
        </nav>

        <div style={{ marginTop: "auto", paddingTop: 14, borderTop: "1px solid var(--border-hairline)", fontSize: "0.8125rem" }}>
          <span className="badge badge-warn" style={{ marginBottom: 6 }}>instance_admin</span>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>{props.email}</div>
          <form method="post" action="/api/auth/logout">
            <button type="submit" className="btn-pill btn-outline" style={{ padding: "5px 12px", fontSize: "0.75rem" }}>
              {isFr ? "Déconnexion" : "Sign out"}
            </button>
          </form>
        </div>
      </aside>

      <div>
        <header className="app-topbar">
          <strong>{tabs.find((t) => t.key === tab)?.label}</strong>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <ThemeToggle locale={props.locale} />
            <span className={`badge ${settings.killSwitchActive ? "badge-err" : "badge-ok"}`}>
              {settings.killSwitchActive ? "KILL SWITCH ON" : "OPERATIONAL"}
            </span>
          </div>
        </header>

        <main className="app-content">
          {statusMsg && <div className="notice-inline" style={{ marginBottom: 18 }}>{statusMsg}</div>}

          {tab === "ops" && (
            <div className="step-anim">
              <div className="kpi-strip">
                <div className="kpi-cell">
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>Monthly Credit Cap</div>
                  <div className="mono" style={{ fontSize: "1.375rem", fontWeight: 700 }}>{settings.monthlyCreditCap.toLocaleString()}</div>
                </div>
                <div className="kpi-cell">
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>Max Active Monitors</div>
                  <div className="mono" style={{ fontSize: "1.375rem", fontWeight: 700 }}>{settings.maxActiveMonitors}</div>
                </div>
                <div className="kpi-cell">
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>Companies</div>
                  <div className="mono" style={{ fontSize: "1.375rem", fontWeight: 700 }}>{companies.length}</div>
                </div>
                <div className="kpi-cell">
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>AI Provider</div>
                  <div className="mono" style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--accent-text)" }}>{props.aiProvider}</div>
                </div>
              </div>

              <h2 style={{ fontSize: "1.125rem", margin: "0 0 12px" }}>
                {isFr ? "Fixer les plafonds de crédits & Kill Switch" : "Set Credit Ceilings & Emergency Kill Switch"}
              </h2>
              <div style={{ display: "grid", gap: 14, maxWidth: 480 }}>
                <div>
                  <label htmlFor="credit-cap" style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", marginBottom: 4 }}>
                    {isFr ? "Plafond mensuel de crédits Context.dev" : "Context.dev Monthly Credit Cap"}
                  </label>
                  <input id="credit-cap" type="number" value={capInput} onChange={(e) => setCapInput(e.target.value)} className="domain-input" />
                </div>
                <div>
                  <label htmlFor="mon-cap" style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", marginBottom: 4 }}>
                    {isFr ? "Plafond de moniteurs actifs" : "Active Monitors Cap"}
                  </label>
                  <input id="mon-cap" type="number" value={monCapInput} onChange={(e) => setMonCapInput(e.target.value)} className="domain-input" />
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      saveSettings({
                        monthlyCreditCap: Number(capInput),
                        maxActiveMonitors: Number(monCapInput),
                      })
                    }
                    className="btn-pill btn-accent"
                  >
                    {isFr ? "Enregistrer les plafonds" : "Save limits"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => saveSettings({ killSwitchActive: !settings.killSwitchActive })}
                    className="btn-pill btn-outline"
                  >
                    {settings.killSwitchActive
                      ? isFr ? "Désactiver le Kill Switch" : "Disable Kill Switch"
                      : isFr ? "Activer le Kill Switch global" : "Activate Global Kill Switch"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === "monitors" && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 12px", fontSize: "1.125rem" }}>
                {isFr ? "Moniteurs partagés actifs" : "Shared Active Monitors"}
              </h2>
              <div style={{ borderTop: "1px solid var(--border-default)" }}>
                {companies.flatMap((c) =>
                  c.documents.map((d) => (
                    <div key={d.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border-hairline)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                      <div>
                        <strong>{c.name}, {d.title}</strong>
                        <div className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{d.officialUrl}</div>
                      </div>
                      <span className="badge badge-ok">active · daily</span>
                    </div>
                  )),
                )}
              </div>
            </div>
          )}

          {tab === "sources" && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 12px", fontSize: "1.125rem" }}>
                {isFr ? "Ajouter une source vérifiée au catalogue" : "Add a verified source to global registry"}
              </h2>
              <div style={{ display: "grid", gap: 10, maxWidth: 520, marginBottom: 28 }}>
                <input placeholder="Company name (e.g. Linear)" value={newName} onChange={(e) => setNewName(e.target.value)} className="domain-input" />
                <input placeholder="Domain (e.g. linear.app)" value={newDomain} onChange={(e) => setNewDomain(e.target.value)} className="domain-input" />
                <input placeholder="Document title (e.g. Pricing)" value={newDocTitle} onChange={(e) => setNewDocTitle(e.target.value)} className="domain-input" />
                <input placeholder="https://linear.app/pricing" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} className="domain-input" />
                <button type="button" disabled={busy || !newName || !newUrl} onClick={addSource} className="btn-pill btn-accent" style={{ width: "fit-content" }}>
                  {isFr ? "+ Ajouter au registre (SSRF vérifié)" : "+ Add to registry (SSRF verified)"}
                </button>
              </div>

              <div style={{ borderTop: "1px solid var(--border-default)" }}>
                {companies.map((c) => (
                  <div key={c.slug} style={{ padding: "12px 0", borderBottom: "1px solid var(--border-hairline)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <img src={c.logoUrl} alt={c.name} width={22} height={22} style={{ objectFit: "contain" }} className={c.invertInDark ? "logo-invert-dark" : undefined} />
                      <strong>{c.name}</strong>
                      <span className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{c.domain}</span>
                    </div>
                    <span className="badge badge-ok">{c.documents.length} URLs</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "providers" && (
            <div className="step-anim">
              <h2 style={{ margin: "0 0 12px", fontSize: "1.125rem" }}>
                {isFr ? "Vérification en direct : Context.dev & AWS Bedrock" : "Live Provider Diagnostics: Context.dev & AWS Bedrock"}
              </h2>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
                <button type="button" disabled={busy} onClick={() => runProbe("probe_context")} className="btn-pill btn-accent">
                  {isFr ? "Tester Context.dev (0 crédit)" : "Test Context.dev live (0 credits)"}
                </button>
                <button type="button" disabled={busy} onClick={() => runProbe("probe_bedrock")} className="btn-pill btn-ink">
                  {isFr ? "Tester AWS Bedrock live" : "Test AWS Bedrock live"}
                </button>
              </div>
              {probeOutput && (
                <div className="notice-inline mono" style={{ whiteSpace: "pre-wrap" }}>
                  {probeOutput}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
