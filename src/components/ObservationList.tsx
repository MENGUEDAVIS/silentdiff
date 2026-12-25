"use client";
import { useState } from "react";
import { cameroon } from "@/data/cameroon";
import type { Locale } from "@/i18n/messages";
import type { Observation } from "@/application/observatory";
import { observatoryPath } from "@/domain/observatory-path";
import styles from "./Observatory.module.css";

type Source = (typeof cameroon)[number];
type Props = {
  locale: Locale;
  rows: readonly Observation[];
  signedIn: boolean;
  available: boolean;
  selected?: string;
  reading: boolean;
};

const topics = {
  orange: [
    "Max it et vos données personnelles",
    "Max it and your personal data",
  ],
  om: ["Conditions générales 2026", "2026 terms and conditions"],
  card: ["Carte virtuelle prépayée", "Prepaid virtual card"],
  mtn: ["Conditions d’abonnement", "Subscriber terms"],
  momo: ["Conditions du service de paiement", "Payment service terms"],
  camtel: ["Offres internet par fibre", "Fibre internet plans"],
} satisfies Record<Source["id"], [string, string]>;

// Reading prompts, never an assertion that the document answers the question.
const prompts = {
  orange: [
    "Quelles données Max it peut-elle utiliser, et pour quoi faire ?",
    "What data may Max it use, and for what purpose?",
  ],
  om: [
    "En cas de transfert au mauvais numéro, où signaler l’erreur ?",
    "Where can you report a transfer to the wrong number?",
  ],
  card: [
    "Si la carte n’est pas créditée, comment déposer une réclamation ?",
    "How can you file a complaint if the card is not credited?",
  ],
  mtn: [
    "Quelles démarches sont prévues pour suspendre ou résilier votre ligne ?",
    "How can you suspend or cancel your line?",
  ],
  momo: [
    "Quels justificatifs garder pour contester un paiement ?",
    "What records should you keep to dispute a payment?",
  ],
  camtel: [
    "Quels frais prévoir au raccordement et chaque mois ?",
    "What would installation and monthly service cost?",
  ],
} satisfies Record<Source["id"], [string, string]>;

function category(source: Source, fr: boolean) {
  if (["om", "card", "momo"].includes(source.id)) return "Mobile Money";
  return fr ? "Télécoms et internet" : "Telecom and internet";
}
function fold(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();
}
function AlertControl({
  row,
  locale,
  signedIn,
  available,
}: { row: Observation } & Pick<Props, "locale" | "signedIn" | "available">) {
  const fr = locale === "fr";
  const [enabled, setEnabled] = useState(row.subscribed);
  const [state, setState] = useState<"ready" | "busy" | "saved" | "error">(
    "ready",
  );
  const busy = state === "busy";
  const next = encodeURIComponent(observatoryPath(locale, row.id));
  async function toggle() {
    setState("busy");
    try {
      const response = await fetch("/api/app/regional", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, enabled: !enabled }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.status !== 204) {
        setState("error");
        return;
      }
      setEnabled(!enabled);
      setState("saved");
    } catch {
      setState("error");
    }
  }
  if (!enabled && (!available || !row.checked || row.paused || row.failed))
    return state === "saved" ? (
      <p role="status">{fr ? "Alertes désactivées." : "Alerts turned off."}</p>
    ) : null;
  if (!signedIn)
    return (
      <details className={styles.subscribe}>
        <summary>
          {fr
            ? "Recevoir les changements par e-mail"
            : "Get email alerts for changes"}
        </summary>
        <p>
          {fr
            ? "Après connexion, confirmez votre choix sur cette page. Aucune alerte n’est activée à l’inscription."
            : "Confirm your choice on this page after signing in. Creating an account does not turn alerts on."}
        </p>
        <div className={styles.actions}>
          <a
            className="btn-pill btn-ink"
            href={`/${locale}/login?mode=register&next=${next}`}
          >
            {fr ? "Créer un compte gratuit" : "Create a free account"}
          </a>
          <a href={`/${locale}/login?next=${next}`}>
            {fr ? "Se connecter" : "Sign in"}
          </a>
        </div>
      </details>
    );
  return (
    <div className={styles.subscribe}>
      <p>
        {fr
          ? "L’envoi nécessite une adresse vérifiée et les alertes générales activées."
          : "Delivery requires a verified address and email alerts enabled in your profile."}{" "}
        <a href={`/${locale}/app?tab=profile`}>
          {fr ? "Mon profil" : "Profile"}
        </a>
      </p>
      <button
        className="btn-pill btn-outline"
        type="button"
        disabled={busy}
        onClick={toggle}
      >
        {busy
          ? fr
            ? "Enregistrement…"
            : "Saving…"
          : enabled
            ? fr
              ? "Arrêter ces e-mails"
              : "Stop these emails"
            : fr
              ? "Recevoir les changements par e-mail"
              : "Get email alerts for changes"}
      </button>
      {state === "saved" && (
        <p role="status">
          {enabled
            ? fr
              ? "Demande d’alertes enregistrée."
              : "Alert preference saved."
            : fr
              ? "Alertes régionales désactivées pour cette source."
              : "Regional alerts turned off for this source."}
        </p>
      )}
      {state === "error" && (
        <p role="alert">
          {fr
            ? "Enregistrement non confirmé. Vérifiez votre profil et rechargez la page avant de réessayer."
            : "Could not confirm the update. Check your profile and reload before trying again."}
        </p>
      )}
    </div>
  );
}

export function ObservationList({
  locale,
  rows,
  signedIn,
  available,
  reading,
  selected,
}: Props) {
  const fr = locale === "fr";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const fmt = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Africa/Douala",
  });
  function date(iso: string) {
    return <time dateTime={iso}>{fmt.format(new Date(iso))}</time>;
  }
  const categories = [...new Set(cameroon.map((s) => category(s, fr)))];
  const sources = [...cameroon];
  const shown = sources.filter(
    (s) =>
      (!filter || category(s, fr) === filter) &&
      fold(
        [
          s.name,
          category(s, fr),
          ...topics[s.id],
          prompts[s.id][fr ? 0 : 1],
          new URL(s.url).hostname,
        ].join(" "),
      ).includes(fold(query)),
  );
  if (selected)
    sources.sort(
      (a, b) => Number(b.id === selected) - Number(a.id === selected),
    );
  return (
    <section className={styles.section}>
      <div className={styles.actions}>
        <h2>{fr ? "Services et documents" : "Services and documents"}</h2>
        <a href="#suggestion">
          {fr ? "Proposer une entreprise" : "Suggest a company"} ↓
        </a>
      </div>
      <div className={styles.filters}>
        <input
          type="search"
          aria-label={fr ? "Rechercher un service" : "Search services"}
          placeholder={
            fr ? "Ex. MoMo, Orange, fibre" : "Try MoMo, Orange, fibre"
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label={fr ? "Catégorie" : "Category"}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">
            {fr ? "Toutes les catégories" : "All categories"}
          </option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <p className={styles.note}>
        {fr
          ? "Si votre pays est le Cameroun, les suivis partagés s’affichent dans votre tableau de bord sans utiliser votre quota. Les e-mails sont facultatifs."
          : "If your country is Cameroon, shared checks appear on your dashboard without using your quota. Emails are optional."}{" "}
        {reading && (
          <a href={`/${locale}/before-you-agree`}>
            {fr ? "Avant de dire oui" : "Before You Agree"} →
          </a>
        )}
      </p>
      {!shown.length && (
        <p role="status">
          {fr ? "Aucun document trouvé." : "No documents found."}{" "}
          <button
            type="button"
            className="btn-pill btn-outline"
            onClick={() => {
              setQuery("");
              setFilter("");
            }}
          >
            {fr ? "Tout afficher" : "Show all"}
          </button>
        </p>
      )}
      {sources.map((s) => {
        const row = rows.find((item) => item.id === s.id);
        return (
          <article
            hidden={!shown.includes(s)}
            aria-labelledby={`service-${s.id}`}
            className={styles.entry}
            key={s.id}
            id={`document-${s.id}`}
            data-selected={selected === s.id}
          >
            <div>
              <small>{category(s, fr)}</small>
              <h3 id={`service-${s.id}`}>{s.name}</h3>
              <p>{topics[s.id][fr ? 0 : 1]}</p>
              <p>{prompts[s.id][fr ? 0 : 1]}</p>
              <div className={styles.actions}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={
                    (fr ? "Source officielle · " : "Official source · ") +
                    s.name
                  }
                >
                  {fr ? "Source officielle" : "Official source"} ↗
                </a>
                {reading && (
                  <a
                    aria-label={
                      (fr ? "Poser une question · " : "Ask a question · ") +
                      s.name
                    }
                    href={`/${locale}/before-you-agree?q=${encodeURIComponent(s.url)}`}
                  >
                    {fr ? "Poser une question" : "Ask a question"} →
                  </a>
                )}
              </div>
            </div>
            <div>
              {selected === s.id && (
                <strong className={styles.label}>
                  {fr ? "Votre choix d’alerte" : "Your alert preference"}
                </strong>
              )}
              {!row ? (
                <p>
                  {fr
                    ? "Suivi non confirmé. Consultez la source officielle."
                    : "Monitoring unconfirmed. Check the official source."}
                </p>
              ) : (
                <>
                  {row.paused && (
                    <p>{fr ? "Vérifications suspendues." : "Checks paused."}</p>
                  )}
                  {row.failed && (
                    <p className={styles.warning}>
                      {fr
                        ? "Dernière lecture non confirmée."
                        : "Latest check could not be confirmed."}
                    </p>
                  )}
                  {row.checked ? (
                    <p>
                      {fr
                        ? "Dernière lecture réussie"
                        : "Last successful check"}{" "}
                      · {date(row.checked)}
                    </p>
                  ) : (
                    <p>
                      {fr
                        ? "Aucune lecture réussie à ce jour."
                        : "No successful check recorded yet."}
                    </p>
                  )}
                  {row.change ? (
                    <>
                      <strong>
                        {fr
                          ? "Dernier changement confirmé"
                          : "Last confirmed change"}{" "}
                        · {date(row.change.date)}
                      </strong>
                      <p>
                        {fr
                          ? "Explication de SilentDiff"
                          : "SilentDiff explanation"}{" "}
                        · {row.change.text}
                      </p>
                    </>
                  ) : (
                    row.checked && (
                      <p>
                        {fr
                          ? "Aucun changement confirmé publié."
                          : "No confirmed change published."}
                      </p>
                    )
                  )}
                  <AlertControl
                    key={String(row.subscribed)}
                    row={row}
                    signedIn={signedIn}
                    available={available}
                    locale={locale}
                  />
                </>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
