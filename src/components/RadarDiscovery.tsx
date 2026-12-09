"use client";

import { useState } from "react";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import {
  buildDiscoveryOutcome,
  type DocumentCategory,
  type DiscoveryOutcome,
  type VerifiedDocumentCandidate,
} from "@/domain/discovery";
import type { Locale } from "@/i18n/messages";

const CATEGORIES: readonly {
  readonly id: DocumentCategory;
  readonly en: string;
  readonly fr: string;
}[] = [
  { id: "tos", en: "Terms of Service", fr: "Conditions d'utilisation" },
  { id: "privacy", en: "Privacy & Data", fr: "Confidentialité et données" },
  { id: "pricing", en: "Pricing & Plans", fr: "Tarifs et forfaits" },
  { id: "api", en: "API & Documentation", fr: "API et documentation" },
  { id: "licenses", en: "Licenses & Policies", fr: "Licences et politiques" },
  { id: "other", en: "Other public changes", fr: "Autres changements publics" },
];

export function RadarDiscovery({ locale }: { locale: Locale }) {
  const isFr = locale === "fr";
  const [domain, setDomain] = useState("stripe.com");
  const [selectedCats, setSelectedCats] = useState<DocumentCategory[]>([
    "tos",
    "pricing",
  ]);
  const [directMode, setDirectMode] = useState(false);
  const [step, setStep] = useState<"start" | "loading" | "results">("start");
  const [outcome, setOutcome] = useState<DiscoveryOutcome | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [activationBusy, setActivationBusy] = useState(false);

  function toggleCategory(id: DocumentCategory) {
    setSelectedCats((prev) => {
      if (prev.includes(id)) return prev.filter((c) => c !== id);
      if (prev.length >= 2) return prev;
      return [...prev, id];
    });
  }

  async function runDiscovery() {
    if (!domain.trim()) return;
    setStep("loading");
    setDiscoveryError(null);
    setOutcome(null);
    setSelectedDocIds([]);
    try {
      const response = await fetch("/api/discovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          directMode
            ? { mode: "direct", url: domain.trim() }
            : {
                mode: "domain",
                domain: domain.trim(),
                categories: selectedCats,
              },
        ),
      });
      const data = (await response.json()) as {
        domain?: string;
        candidates?: VerifiedDocumentCandidate[];
        error?: string;
      };
      if (!response.ok) {
        setDiscoveryError(
          response.status === 401
            ? isFr
              ? "Connectez-vous pour rechercher les pages officielles."
              : "Sign in to search official pages."
            : (data.error ??
                (isFr ? "La recherche a échoué." : "Discovery failed.")),
        );
        setStep("start");
        return;
      }
      const next = buildDiscoveryOutcome(
        data.domain ?? domain.trim(),
        data.candidates ?? [],
      );
      setOutcome(next);
      setStep("results");
    } catch {
      setDiscoveryError(
        isFr
          ? "Impossible de joindre le service de découverte."
          : "Could not reach the discovery service.",
      );
      setStep("start");
    }
  }

  function toggleDoc(id: string) {
    setSelectedDocIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  }

  async function activateSelectedDocuments() {
    if (selectedDocIds.length === 0 || activationBusy) return;
    setActivationBusy(true);
    setDiscoveryError(null);
    try {
      const response = await fetch("/api/app/monitors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentIds: selectedDocIds }),
      });
      const data = (await response.json()) as {
        error?: string;
        activated?: readonly unknown[];
        failed?: readonly unknown[];
      };
      if (!response.ok && response.status !== 207) {
        setDiscoveryError(
          response.status === 401
            ? isFr
              ? "Connectez-vous pour activer le suivi."
              : "Sign in to activate monitoring."
            : (data.error ??
                (isFr
                  ? "Impossible d'activer le suivi."
                  : "Could not activate monitoring.")),
        );
        return;
      }
      if (!data.activated?.length) {
        setDiscoveryError(
          data.failed?.length
            ? isFr
              ? "Aucun suivi n'a été activé. Réessayez dans quelques instants."
              : "No monitors were activated. Try again shortly."
            : isFr
              ? "Sélectionnez au moins une page."
              : "Select at least one page.",
        );
        return;
      }
      window.location.assign(
        `/${locale}/app?monitoring=activated${data.failed?.length ? "&partial=1" : ""}`,
      );
    } catch {
      setDiscoveryError(
        isFr
          ? "Impossible de joindre le service de suivi."
          : "Could not reach the monitoring service.",
      );
    } finally {
      setActivationBusy(false);
    }
  }

  return (
    <div>
      <div className="radar-stage">
        <div className="radar-card">
          {step === "start" && (
            <div className="step-anim">
              <label
                htmlFor="radar-domain-input"
                style={{ display: "block", fontWeight: 600, marginBottom: 8 }}
              >
                {isFr
                  ? "Quelle entreprise souhaitez-vous suivre ?"
                  : "Which company would you like to follow?"}
              </label>
              <input
                id="radar-domain-input"
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder={
                  directMode
                    ? "https://stripe.com/legal/ssa"
                    : isFr
                      ? "Entrez un domaine, comme stripe.com ou openai.com"
                      : "Enter a company domain, such as stripe.com or openai.com"
                }
                className="domain-input"
              />

              {!directMode && (
                <div style={{ marginTop: 18 }}>
                  <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>
                    {isFr
                      ? "Qu'est-ce qui compte pour vous ?"
                      : "What matters to you?"}
                  </div>
                  <p
                    style={{
                      margin: "2px 0 12px",
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isFr
                      ? "Choisissez jusqu'à deux thèmes. Nous recherchons les pages officielles vérifiées."
                      : "Pick up to two topics. We find verified official pages for you."}
                  </p>
                  <div className="category-grid">
                    {CATEGORIES.map((cat) => {
                      const pressed = selectedCats.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          aria-pressed={pressed}
                          onClick={() => toggleCategory(cat.id)}
                          className="cat-btn"
                        >
                          <span>{isFr ? cat.fr : cat.en}</span>
                          {pressed && <span aria-hidden="true">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="discovery-meta">
                <span>
                  {isFr
                    ? `${selectedCats.length} sur 2 thèmes sélectionnés`
                    : `${selectedCats.length} of 2 topics selected`}
                </span>
                <span>
                  {isFr
                    ? "Suivi gratuit 30 jours, renouvellement manuel"
                    : "Free 30-day monitoring, manual renewal"}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void runDiscovery()}
                disabled={
                  !domain.trim() || (!directMode && selectedCats.length === 0)
                }
                className="btn-pill btn-accent"
                style={{ width: "100%", padding: "13px 20px" }}
              >
                {isFr
                  ? "Découvrir les documents officiels →"
                  : "Discover official documents →"}
              </button>
              {discoveryError ? (
                <p
                  role="alert"
                  style={{ color: "var(--err-text)", margin: "10px 0 0" }}
                >
                  {discoveryError}
                </p>
              ) : null}

              <div
                style={{
                  textAlign: "center",
                  marginTop: 12,
                  fontSize: "0.8125rem",
                  color: "var(--text-secondary)",
                }}
              >
                {isFr
                  ? "Vous avez déjà le lien exact ? "
                  : "Already have an exact link? "}
                <button
                  type="button"
                  onClick={() => {
                    setDirectMode((v) => !v);
                    setDomain("");
                  }}
                  style={{
                    background: "none",
                    border: 0,
                    color: "var(--accent-text)",
                    fontWeight: 600,
                    cursor: "pointer",
                    textDecoration: "underline",
                  }}
                >
                  {directMode
                    ? isFr
                      ? "Revenir à la recherche par entreprise"
                      : "Back to company discovery"
                    : isFr
                      ? "Utiliser une URL directe"
                      : "Use a direct document URL"}
                </button>
              </div>
            </div>
          )}

          {step === "loading" && (
            <div className="step-anim" role="status">
              <h2 style={{ margin: "0 0 8px", fontSize: "1.25rem" }}>
                {isFr
                  ? "Recherche des pages officielles..."
                  : "Finding official pages..."}
              </h2>
              <p
                style={{
                  margin: 0,
                  color: "var(--text-secondary)",
                  fontSize: "0.9375rem",
                }}
              >
                {isFr
                  ? "Recherche Context.dev sur le domaine et ses sous-domaines. Aucun suivi n'est créé avant votre confirmation."
                  : "Searching this domain and its subdomains with Context.dev. Nothing activates until you confirm."}
              </p>
            </div>
          )}

          {step === "results" && outcome && (
            <div className="step-anim">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 14,
                }}
              >
                <button
                  type="button"
                  onClick={() => setStep("start")}
                  className="btn-pill btn-outline"
                  style={{ padding: "6px 14px", fontSize: "0.8125rem" }}
                >
                  {isFr ? "← Changer d'entreprise" : "← Change company"}
                </button>
                <span className="badge badge-blue">{outcome.domain}</span>
              </div>

              {outcome.status === "found" ? (
                <>
                  <h2 style={{ margin: "0 0 6px", fontSize: "1.2rem" }}>
                    {isFr
                      ? "Choisissez les pages à suivre"
                      : "Choose pages to follow"}
                  </h2>
                  <div className="candidate-list">
                    {outcome.candidates.map((doc) => {
                      const checked = selectedDocIds.includes(doc.id);
                      return (
                        <label
                          key={doc.id}
                          className={`candidate-item ${checked ? "is-selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDoc(doc.id)}
                          />
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              {doc.title}{" "}
                              <span
                                className={
                                  doc.verifiedBy === "provider_discovered"
                                    ? "badge badge-blue"
                                    : "badge badge-ok"
                                }
                              >
                                {doc.verifiedBy === "provider_discovered"
                                  ? isFr
                                    ? "Page trouvée"
                                    : "Found page"
                                  : isFr
                                    ? "Vérifié"
                                    : "Verified"}
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: "0.875rem",
                                color: "var(--text-secondary)",
                              }}
                            >
                              {doc.description}
                            </div>
                            <div
                              className="mono"
                              style={{
                                fontSize: "0.75rem",
                                color: "var(--text-muted)",
                              }}
                            >
                              {doc.officialUrl}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => void activateSelectedDocuments()}
                    disabled={activationBusy || selectedDocIds.length === 0}
                    className="btn-pill btn-accent"
                    style={{
                      width: "100%",
                      padding: "13px 20px",
                      marginTop: 12,
                      opacity:
                        activationBusy || selectedDocIds.length === 0
                          ? 0.6
                          : 1,
                    }}
                  >
                    {activationBusy
                      ? isFr
                        ? "Activation du suivi…"
                        : "Activating monitoring…"
                      : isFr
                        ? `Activer le suivi (${selectedDocIds.length}) →`
                        : `Activate monitoring (${selectedDocIds.length}) →`}
                  </button>
                </>
              ) : (
                <div className="notice-inline">
                  <strong>
                    {isFr
                      ? "Aucune page officielle correspondante n'a été trouvée."
                      : "No matching official pages were found."}
                  </strong>{" "}
                  {isFr
                    ? "Essayez un autre thème ou indiquez l'URL HTTPS exacte de la page."
                    : "Try another topic or provide the exact HTTPS page URL."}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Real company logos fetched via Context.dev Brand API */}
      <div className="brand-strip">
        <div className="brand-strip-label">
          {isFr
            ? "Commencez avec une entreprise vérifiée"
            : "Start with a verified company"}
        </div>
        <div className="brand-logo-row">
          {PUBLIC_CATALOGUE_COMPANIES.map((c) => (
            <button
              key={c.slug}
              type="button"
              className="brand-pick"
              onClick={() => {
                setDomain(c.domain);
                setDirectMode(false);
                setStep("start");
              }}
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
      </div>
    </div>
  );
}
