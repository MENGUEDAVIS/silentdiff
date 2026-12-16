"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { ApiError, problemMessage, requestApi } from "@/components/api";
import { CompanyLogo } from "@/components/CompanyLogo";
import {
  pendingLink,
  savePendingLink,
  type CustomDocument,
} from "@/components/pending-link";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { catalogueIcon } from "@/data/popular-sources";
import { categoryName } from "@/i18n/workspace";
import {
  buildDiscoveryOutcome,
  cataloguePath,
  directPath,
  DOCUMENT_CATEGORIES,
  documentLink,
  DocumentCandidateSchema,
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

export function RadarDiscovery({
  locale,
  demo,
  role,
  initialDomain,
  initialDirect = false,
  initialCategories,
  initialResults,
  initialSelection = [],
  initialRegion = "",
  verificationPending,
  emailAlertsEnabled = false,
}: {
  locale: Locale;
  demo: boolean;
  role?: "user" | "instance_admin";
  initialDomain: string;
  initialDirect?: boolean;
  initialCategories: readonly DocumentCategory[];
  initialResults: readonly VerifiedDocumentCandidate[];
  initialSelection?: readonly string[];
  initialRegion?: string;
  verificationPending: boolean;
  emailAlertsEnabled?: boolean;
}) {
  const isFr = locale === "fr";
  const [domain, setDomain] = useState(initialDirect ? "" : initialDomain);
  const [custom, setCustom] = useState<CustomDocument>();
  const [selectedCats, setSelectedCats] = useState<DocumentCategory[]>(
    initialCategories.slice(0, 2),
  );
  const [explicitLink, setExplicitLink] = useState(initialDirect);
  const [region, setRegion] = useState(initialRegion);
  const link = documentLink(domain, explicitLink);
  const directMode = explicitLink || !!link;
  const [step, setStep] = useState<"start" | "loading" | "results">(
    initialResults.length ? "results" : "start",
  );
  const [outcome, setOutcome] = useState<DiscoveryOutcome | null>(
    initialResults.length
      ? buildDiscoveryOutcome(initialDomain, initialResults)
      : null,
  );
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>(() =>
    initialResults
      .filter((doc) => initialSelection.includes(doc.id))
      .map((doc) => doc.id),
  );
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [activationBusy, setActivationBusy] = useState(false);
  const [wantAlerts, setWantAlerts] = useState(false);
  const router = useRouter();

  const [activated, setActivated] = useState<string[]>([]);
  const [login, setLogin] = useState<string | null>(null);
  const [verify, setVerify] = useState(verificationPending);
  useEffect(() => {
    if (!initialDirect) return;
    const pending = pendingLink();
    if (pending) setDomain(pending.url);
    if (pending === undefined) {
      setDiscoveryError(
        isFr
          ? "Collez à nouveau le lien de la page."
          : "Paste the page link again.",
      );
    }
  }, [initialDirect, isFr]);
  const soleResultUrl =
    outcome?.status === "found" && outcome.candidates.length === 1
      ? outcome.candidates[0]?.officialUrl
      : undefined;
  const docs =
    outcome?.status === "found"
      ? outcome.candidates.filter((doc) => selectedDocIds.includes(doc.id))
      : [];

  function resumePath(company: string) {
    return cataloguePath(
      locale,
      company,
      docs.length ? docs.map((doc) => doc.category) : selectedCats,
      docs.map((doc) => doc.id),
      region,
    );
  }

  function resetMessages() {
    setDiscoveryError(null);
    setLogin(null);
    setVerify(false);
  }
  function showFailure(error: unknown, searching = false) {
    if (error instanceof ApiError) {
      if (
        !searching &&
        directMode &&
        soleResultUrl &&
        (error.code === "UNAUTHORIZED" ||
          error.code === "EMAIL_VERIFICATION_REQUIRED")
      ) {
        savePendingLink(soleResultUrl, custom);
      }
      if (error.code === "UNAUTHORIZED") {
        const company =
          error.domain ?? (searching ? undefined : outcome?.domain);
        const next = directMode
          ? directPath(locale)
          : company
            ? searching
              ? cataloguePath(locale, company, selectedCats)
              : resumePath(company)
            : null;
        setLogin(
          next
            ? `/${locale}/login?next=${encodeURIComponent(next)}`
            : `/${locale}/login`,
        );
      }
      if (error.code === "EMAIL_VERIFICATION_REQUIRED") setVerify(true);
    }
    setDiscoveryError(
      !role && error instanceof ApiError && error.code === "UNAUTHORIZED"
        ? isFr
          ? "Connectez-vous pour rechercher les documents de ce site. Le domaine et les thèmes choisis seront conservés."
          : "Sign in to search this site. Your domain and selected topics will be kept."
        : problemMessage(error, locale),
    );
  }
  function toggleCategory(id: DocumentCategory) {
    setSelectedCats((prev) => {
      if (prev.includes(id)) return prev.filter((c) => c !== id);
      if (prev.length >= 2) return prev;
      return [...prev, id];
    });
  }

  async function runDiscovery() {
    if (!domain.trim() || step === "loading") return;
    setStep("loading");
    resetMessages();
    setOutcome(null);
    setRegion("");
    setSelectedDocIds([]);
    setCustom(undefined);
    setWantAlerts(false);
    setActivated([]);
    try {
      const data = await requestApi(
        "/api/discovery",
        z.object({
          domain: z.string(),
          candidates: z.array(DocumentCandidateSchema),
          partial: z.boolean().optional(),
        }),
        "POST",
        link
          ? { mode: "direct", url: link, preview: true }
          : {
              mode: "domain",
              domain: domain.trim().split(/[?#]/, 1)[0],
              categories: selectedCats,
            },
      );
      setOutcome(buildDiscoveryOutcome(data.domain, data.candidates));
      if (data.partial)
        setDiscoveryError(
          isFr
            ? "La recherche est incomplète. Vous pouvez suivre les pages trouvées ou coller le lien de la page manquante."
            : "Search was incomplete. You can monitor the pages found or paste the missing page link.",
        );
      const supplied = data.candidates[0];
      if (link && supplied?.verifiedBy === "user_supplied") {
        setSelectedDocIds([supplied.id]);
        const previous = initialDirect ? pendingLink() : null;
        setCustom(
          previous?.url === supplied.officialUrl && previous.custom
            ? previous.custom
            : {
                companyName: data.domain.slice(0, 120),
                documentTitle: supplied.title,
                category: supplied.category,
              },
        );
      }
      setStep("results");
    } catch (error) {
      showFailure(error, true);
      setStep("start");
    }
  }
  function toggleDoc(id: string) {
    setSelectedDocIds((prev) =>
      prev.includes(id)
        ? prev.filter((value) => value !== id)
        : prev.length < 3
          ? [...prev, id]
          : prev,
    );
  }

  async function activateSelectedDocuments() {
    if (!docs.length || activationBusy || outcome?.status !== "found") return;
    const first = docs[0];
    if (role !== "user") {
      if (first?.verifiedBy === "user_supplied") {
        const loginPath = `/${locale}/login?next=${encodeURIComponent(directPath(locale))}`;
        if (!savePendingLink(first.officialUrl)) {
          setDiscoveryError(
            isFr
              ? "Reconnectez-vous puis collez à nouveau le lien."
              : "Sign in and paste the link again.",
          );
          setLogin(loginPath);
          return;
        }
        window.location.assign(loginPath);
        return;
      }
      window.location.assign(
        `/${locale}/login?next=${encodeURIComponent(
          resumePath(outcome.domain),
        )}`,
      );
      return;
    }
    const optIn = !demo && !emailAlertsEnabled && wantAlerts;
    const preference = optIn ? { enableEmailAlerts: true } : {};
    const warning = isFr
      ? "L’activation des e-mails n’a pas pu être confirmée. Vérifiez votre profil."
      : "We couldn't confirm email alerts. Check your profile.";
    let alertsUnavailable = false;
    setActivationBusy(true);
    resetMessages();
    try {
      if (first?.verifiedBy === "user_supplied") {
        if (!custom?.companyName.trim() || !custom.documentTitle.trim())
          throw new ApiError("INVALID_INPUT");
        const result = await requestApi(
          "/api/app/subscriptions",
          z.object({
            subscription: z.object({ id: z.string() }),
            alertsEnabled: z.boolean().optional(),
          }),
          "POST",
          {
            ...custom,
            ...preference,
            sourceUrl: first.officialUrl,
          },
        );
        alertsUnavailable = optIn && !result.alertsEnabled;
        if (pendingLink()?.url === first.officialUrl) savePendingLink(null);
      } else {
        const result = await requestApi(
          "/api/app/monitors",
          z.object({
            alertsEnabled: z.boolean().optional(),
            activated: z.array(z.object({ sourceUrl: z.string() })),
            failed: z.array(
              z.object({ sourceUrl: z.string(), code: z.string() }),
            ),
          }),
          "POST",
          { documentIds: selectedDocIds, ...preference },
        );
        alertsUnavailable =
          optIn && result.activated.length > 0 && !result.alertsEnabled;
        if (result.failed.length) {
          if (result.activated.length) {
            setWantAlerts(false);
            router.refresh();
          }
          const success = new Set(
            result.activated.map((item) => item.sourceUrl),
          );
          const complete = docs
            .filter((doc) => success.has(doc.officialUrl))
            .map((doc) => doc.id);
          setActivated((previous) => [...previous, ...complete]);
          setSelectedDocIds((previous) =>
            previous.filter((id) => !complete.includes(id)),
          );
          const failures = result.failed.map((item) => {
            const title =
              docs.find((doc) => doc.officialUrl === item.sourceUrl)?.title ??
              item.sourceUrl;
            return `${title} · ${problemMessage(item.code, locale)}`;
          });
          setDiscoveryError(
            [
              result.activated.length
                ? isFr
                  ? `${result.activated.length} suivi(s) activé(s). Les autres restent sélectionnés.`
                  : `${result.activated.length} monitor(s) activated. The rest are still selected.`
                : isFr
                  ? "Aucun suivi activé."
                  : "No monitors activated.",
              ...(alertsUnavailable ? [warning] : []),
              ...failures,
            ].join("\n"),
          );
          return;
        }
        if (result.activated.length !== docs.length)
          throw new ApiError("MONITOR_ACTIVATION_FAILED");
      }
      window.location.assign(
        `/${locale}/app?monitoring=activated${alertsUnavailable ? "&error=alerts_unconfirmed" : ""}`,
      );
    } catch (error) {
      showFailure(error);
    } finally {
      setActivationBusy(false);
    }
  }
  return (
    <div>
      <div className="radar-stage">
        <div className="radar-card">
          {demo && (
            <p className="notice-inline">
              {isFr
                ? "Démo en mémoire. Seuls le catalogue et les liens fournis sont disponibles. Aucun e-mail n’est envoyé."
                : "In-memory demo. Only catalogue pages and supplied URLs are available. No emails are sent."}
            </p>
          )}
          {verify && (
            <p className="notice-inline">
              <Link href={`/${locale}/app`}>
                {isFr
                  ? "Confirmez votre adresse depuis votre espace pour activer le suivi."
                  : "Verify your email in your workspace to start monitoring."}
              </Link>
            </p>
          )}
          {step === "start" && (
            <div className="step-anim">
              <label
                htmlFor="radar-domain-input"
                style={{ display: "block", fontWeight: 600, marginBottom: 8 }}
              >
                {isFr
                  ? "Domaine du site ou lien d’une page"
                  : "Site domain or page link"}
              </label>
              <input
                id="radar-domain-input"
                type="text"
                value={domain}
                maxLength={2048}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    (directMode || selectedCats.length)
                  )
                    void runDiscovery();
                }}
                onChange={(e) => {
                  setDomain(e.target.value);
                  resetMessages();
                }}
                placeholder={
                  directMode
                    ? "https://stripe.com/legal/ssa"
                    : isFr
                      ? "Ex. stripe.com ou exemple.com/cgu"
                      : "E.g. stripe.com or example.com/terms"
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
                      ? "Choisissez jusqu’à deux thèmes. Vérifiez les pages proposées avant de lancer le suivi."
                      : "Pick up to two topics and review the suggested pages before monitoring."}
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
                {!directMode && (
                  <span>
                    {isFr
                      ? `${selectedCats.length} sur 2 thèmes sélectionnés`
                      : `${selectedCats.length} of 2 topics selected`}
                  </span>
                )}
                <span>{isFr ? "Renouvellement manuel" : "Manual renewal"}</span>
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
                {directMode
                  ? isFr
                    ? "Afficher cette page à suivre →"
                    : "Preview this page →"
                  : isFr
                    ? "Découvrir les documents officiels →"
                    : "Discover official documents →"}
              </button>
              <div
                style={{
                  textAlign: "center",
                  marginTop: 12,
                  fontSize: "0.8125rem",
                  color: "var(--text-secondary)",
                }}
              >
                {!directMode &&
                  (isFr
                    ? "Vous avez déjà le lien exact ? "
                    : "Already have an exact link? ")}
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    if (initialDirect && directMode) savePendingLink(null);
                    setExplicitLink(!directMode);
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
                  ? "Recherche en cours. Aucun suivi ne démarre sans votre confirmation."
                  : "Searching for pages. Monitoring starts only after you confirm."}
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
                  disabled={activationBusy}
                  onClick={() => {
                    resetMessages();
                    setStep("start");
                  }}
                  className="btn-pill btn-outline"
                  style={{ padding: "6px 14px", fontSize: "0.8125rem" }}
                >
                  {isFr ? "← Changer d'entreprise" : "← Change company"}
                </button>
                <span className="badge badge-blue" style={{ gap: 6 }}>
                  <CompanyLogo
                    icon={catalogueIcon(outcome.domain, soleResultUrl)}
                    size={16}
                  />
                  {outcome.domain}
                </span>
              </div>

              {outcome.status === "found" ? (
                <>
                  <h2 style={{ margin: "0 0 6px", fontSize: "1.2rem" }}>
                    {directMode
                      ? isFr
                        ? "Confirmez la page à suivre"
                        : "Confirm the page to monitor"
                      : isFr
                        ? "Choisissez les pages à suivre"
                        : "Choose pages to follow"}
                  </h2>
                  <div className="candidate-list">
                    {outcome.candidates.map((doc) => {
                      const done = activated.includes(doc.id);
                      const checked = done || selectedDocIds.includes(doc.id);
                      return (
                        <label
                          key={doc.id}
                          className={`candidate-item ${checked ? "is-selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={
                              activationBusy ||
                              done ||
                              (!checked && selectedDocIds.length >= 3)
                            }
                            onChange={() => toggleDoc(doc.id)}
                          />
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              {doc.title}{" "}
                              <span
                                className={
                                  doc.verifiedBy === "provider_discovered" ||
                                  doc.verifiedBy === "user_supplied"
                                    ? "badge badge-blue"
                                    : "badge badge-ok"
                                }
                              >
                                {done
                                  ? isFr
                                    ? "Activé"
                                    : "Active"
                                  : doc.verifiedBy === "user_supplied"
                                    ? isFr
                                      ? "Lien fourni"
                                      : "Supplied link"
                                    : doc.verifiedBy === "provider_discovered"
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
                  {custom && role === "user" && (
                    <details style={{ marginBottom: 16 }}>
                      <summary style={{ cursor: "pointer" }}>
                        {isFr
                          ? "Personnaliser le nom et la catégorie"
                          : "Customize name and category"}
                      </summary>
                      <p>
                        {isFr
                          ? "Ces champs s’appliquent aux nouvelles pages. Une page déjà suivie conserve son nom, son titre et sa catégorie."
                          : "These fields apply to new pages. An existing page keeps its company name, title and category."}
                      </p>
                      <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
                        <label>
                          {isFr ? "Nom de l’entreprise" : "Company name"}
                          <input
                            className="domain-input"
                            maxLength={120}
                            value={custom.companyName}
                            onChange={(e) =>
                              setCustom({
                                ...custom,
                                companyName: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          {isFr ? "Titre du document" : "Document title"}
                          <input
                            className="domain-input"
                            maxLength={160}
                            value={custom.documentTitle}
                            onChange={(e) =>
                              setCustom({
                                ...custom,
                                documentTitle: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          {isFr ? "Catégorie" : "Category"}
                          <select
                            className="domain-input"
                            value={custom.category}
                            onChange={(e) =>
                              setCustom({
                                ...custom,
                                category: z
                                  .enum(DOCUMENT_CATEGORIES)
                                  .parse(e.target.value),
                              })
                            }
                          >
                            {DOCUMENT_CATEGORIES.map((value) => (
                              <option key={value} value={value}>
                                {categoryName(value, locale)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </details>
                  )}
                  {role === "user" && !demo && (
                    <div className="watch-preferences">
                      {emailAlertsEnabled ? (
                        <strong>
                          {isFr
                            ? "Alertes par e-mail activées"
                            : "Email alerts are on"}
                        </strong>
                      ) : (
                        <label>
                          <input
                            type="checkbox"
                            checked={wantAlerts}
                            disabled={activationBusy}
                            onChange={(event) =>
                              setWantAlerts(event.target.checked)
                            }
                          />
                          <strong>
                            {isFr
                              ? "Recevoir les alertes par e-mail pour tous mes suivis actifs"
                              : "Email me alerts for all my active watches"}
                          </strong>
                        </label>
                      )}
                      <p>
                        {isFr
                          ? "La première lecture sert de référence. Les e-mails signalent les changements et les échecs répétés de vérification."
                          : "The first check sets a baseline. Emails report changes and repeated check failures."}
                      </p>
                      {!emailAlertsEnabled && !wantAlerts && (
                        <p>
                          {isFr
                            ? "Sans e-mail, consultez vos suivis dans le tableau de bord."
                            : "With email off, check your watches in the dashboard."}
                        </p>
                      )}
                    </div>
                  )}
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
                        activationBusy || selectedDocIds.length === 0 ? 0.6 : 1,
                    }}
                  >
                    {activationBusy
                      ? isFr
                        ? "Activation du suivi…"
                        : "Activating monitoring…"
                      : role !== "user"
                        ? isFr
                          ? "Se connecter pour suivre →"
                          : "Sign in to monitor →"
                        : demo
                          ? isFr
                            ? "Simuler le suivi →"
                            : "Simulate monitoring →"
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
                    : "Try another topic or provide the exact HTTPS page URL."}{" "}
                  <button
                    type="button"
                    className="btn-pill btn-outline"
                    onClick={() => {
                      resetMessages();
                      setExplicitLink(true);
                      setDomain("");
                      setStep("start");
                    }}
                  >
                    {isFr ? "Saisir le lien de la page" : "Enter a page link"}
                  </button>
                </div>
              )}
            </div>
          )}
          {discoveryError && (
            <p
              role="alert"
              style={{
                color: "var(--err-text)",
                whiteSpace: "pre-line",
                overflowWrap: "anywhere",
                margin: "10px 0 0",
              }}
            >
              {discoveryError}
            </p>
          )}
          {login && (
            <Link href={login} className="btn-pill btn-outline">
              {isFr ? "Se connecter" : "Sign in"}
            </Link>
          )}
          {activated.length > 0 && step === "results" && (
            <Link href={`/${locale}/app`} className="btn-pill btn-outline">
              {isFr ? "Voir mes suivis" : "View my monitors"}
            </Link>
          )}
        </div>
      </div>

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
              disabled={activationBusy || step === "loading"}
              className="brand-pick"
              onClick={() => {
                resetMessages();
                setDomain(c.domain);
                if (initialDirect) savePendingLink(null);
                setExplicitLink(false);
                setStep("start");
              }}
            >
              <CompanyLogo icon={c} size={32} />
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
