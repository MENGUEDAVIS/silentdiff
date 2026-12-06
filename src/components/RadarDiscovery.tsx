"use client";

import Link from "next/link";
import { useState } from "react";
import {
  lookupVerifiedCatalogueCandidates,
  PUBLIC_CATALOGUE_COMPANIES,
} from "@/data/catalogue";
import {
  buildDiscoveryOutcome,
  type DocumentCategory,
  type DiscoveryOutcome,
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

  function toggleCategory(id: DocumentCategory) {
    setSelectedCats((prev) => {
      if (prev.includes(id)) return prev.filter((c) => c !== id);
      if (prev.length >= 2) return prev;
      return [...prev, id];
    });
  }

  function runDiscovery() {
    if (!domain.trim()) return;
    setStep("loading");
    window.setTimeout(() => {
      const candidates = lookupVerifiedCatalogueCandidates(domain, selectedCats);
      const next = buildDiscoveryOutcome(domain.trim(), candidates);
      setOutcome(next);
      setSelectedDocIds(
        next.status === "verified" && next.candidates[0]
          ? [next.candidates[0].id]
          : [],
      );
      setStep("results");
    }, 450);
  }

  function toggleDoc(id: string) {
    setSelectedDocIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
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
                    {isFr ? "Qu'est-ce qui compte pour vous ?" : "What matters to you?"}
                  </div>
                  <p style={{ margin: "2px 0 12px", fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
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
                onClick={runDiscovery}
                disabled={!domain.trim() || (!directMode && selectedCats.length === 0)}
                className="btn-pill btn-accent"
                style={{ width: "100%", padding: "13px 20px" }}
              >
                {isFr
                  ? "Découvrir les documents officiels →"
                  : "Discover official documents →"}
              </button>

              <div style={{ textAlign: "center", marginTop: 12, fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                {isFr ? "Vous avez déjà le lien exact ? " : "Already have an exact link? "}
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
                {isFr ? "Recherche des pages officielles..." : "Finding official pages..."}
              </h2>
              <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "0.9375rem" }}>
                {isFr
                  ? "Vérification du domaine et du catalogue public. Aucun suivi n'est créé avant votre confirmation."
                  : "Checking verified domain and public catalogue. Nothing activates until you confirm."}
              </p>
            </div>
          )}

          {step === "results" && outcome && (
            <div className="step-anim">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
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

              {outcome.status === "verified" ? (
                <>
                  <h2 style={{ margin: "0 0 6px", fontSize: "1.2rem" }}>
                    {isFr
                      ? "Confirmez les documents à suivre"
                      : "Confirm the documents to follow"}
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
                              <span className="badge badge-ok">
                                {isFr ? "Vérifié" : "Verified"}
                              </span>
                            </div>
                            <div style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>
                              {doc.description}
                            </div>
                            <div className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                              {doc.officialUrl}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <Link
                    href={`/${locale}/login?draft=${encodeURIComponent(selectedDocIds.join(","))}`}
                    className="btn-pill btn-accent"
                    style={{ width: "100%", padding: "13px 20px", marginTop: 12 }}
                  >
                    {isFr
                      ? "Se connecter pour activer ces alertes →"
                      : "Sign in to activate alerts →"}
                  </Link>
                </>
              ) : (
                <div className="notice-inline">
                  <strong>
                    {isFr
                      ? "Aucun document vérifié trouvé dans le catalogue pour ce domaine."
                      : "No verified catalogue documents found for this domain."}
                  </strong>{" "}
                  {isFr
                    ? "SilentDiff n'invente jamais d'URL. Connectez-vous pour lancer une découverte vérifiée ou soumettre une URL directe."
                    : "SilentDiff never guesses URLs. Sign in to run a verified live discovery or submit a direct HTTPS document URL."}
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
