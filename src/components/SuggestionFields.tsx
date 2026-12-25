"use client";
import { useState } from "react";
import type { Locale } from "@/i18n/messages";
import { categories } from "@/i18n/suggestions";
import styles from "./Suggestions.module.css";

export function SuggestionFields({
  locale,
  countries,
  demo,
}: {
  locale: Locale;
  countries: { value: string; label: string }[];
  demo: boolean;
}) {
  const fr = locale === "fr";
  const [correction, setCorrection] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <div className={styles.panel} role="status">
        <p>
          {fr
            ? "Merci. L’équipe examinera votre proposition. L’envoi ne déclenche aucun suivi."
            : "Thank you. The team will review your suggestion. No monitoring has been started."}
        </p>
        <button
          className="btn-pill btn-outline"
          onClick={() => {
            setSent(false);
            setCorrection(false);
          }}
        >
          {fr ? "Faire une autre proposition" : "Make another suggestion"}
        </button>
      </div>
    );
  return (
    <form
      className={styles.panel}
      method="post"
      action="/api/suggestions"
      autoComplete="off"
      onSubmit={async (e) => {
        e.preventDefault();
        if (demo || busy) return;
        const form = e.currentTarget;
        const data = Object.fromEntries(new FormData(form));
        setError("");
        setBusy(true);
        try {
          const r = await fetch("/api/suggestions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
            credentials: "omit",
            signal: AbortSignal.timeout(15000),
          });
          if (r.status === 202) {
            setSent(true);
            return;
          }
          if (r.status === 429) {
            setError(
              fr
                ? "La limite d’envoi est atteinte. Réessayez dans une heure."
                : "Too many submissions this hour. Try again in an hour.",
            );
            return;
          }
          if (r.status === 400) {
            const body: unknown = await r.json();
            const field =
              body && typeof body === "object" && "field" in body
                ? body.field
                : null;
            setError(
              field === "website"
                ? fr
                  ? "Indiquez uniquement le domaine officiel, sans chemin ni paramètres."
                  : "Enter just the official domain without a path or query."
                : fr
                  ? "Vérifiez le nom et votre texte. Retirez les coordonnées, liens, chiffres confidentiels ou détails d’un litige personnel."
                  : "Check the name and message. Remove contact details, links, private numbers or personal complaints.",
            );
            if (field === "website" || field === "name" || field === "reason")
              form.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
            return;
          }
          setError(
            fr
              ? "Envoi indisponible. Réessayez plus tard."
              : "Submissions are unavailable. Try again later.",
          );
        } catch {
          setError(
            fr
              ? "Envoi non confirmé. Vérifiez votre connexion et réessayez."
              : "Submission unconfirmed. Check your connection and retry.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>
        {fr
          ? "Pour signaler un débit ou un litige personnel, contactez votre opérateur. N’indiquez ici ni numéro, ni code, ni information personnelle."
          : "For a debit or a personal dispute, contact your provider. Leave out numbers, codes and personal information."}
      </p>
      <label>
        {fr ? "Votre proposition" : "What would you like to do?"}
        <select
          name="kind"
          value={correction ? "correction" : "company"}
          onChange={(e) => setCorrection(e.target.value === "correction")}
        >
          <option value="company">
            {fr ? "Proposer un service" : "Suggest a service"}
          </option>
          <option value="correction">
            {fr ? "Signaler une erreur" : "Report an error"}
          </option>
        </select>
      </label>
      <div className={styles.pair}>
        <label>
          {fr ? "Entreprise ou service" : "Company or service"}
          <input name="name" required maxLength={64} />
        </label>
        <label>
          {fr ? "Pays" : "Country"}
          <select name="country" required defaultValue="CM">
            {countries.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {fr ? "Site officiel (facultatif)" : "Official website (optional)"}
          <input
            name="website"
            maxLength={260}
            placeholder="example.cm"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label>
          {fr ? "Secteur (facultatif)" : "Category (optional)"}
          <select name="category">
            <option value="">{fr ? "Non précisé" : "Not specified"}</option>
            {Object.entries(categories).map(([id, labels]) => (
              <option key={id} value={id}>
                {labels[fr ? 0 : 1]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        {correction
          ? fr
            ? "Quelle information faut-il vérifier ?"
            : "Which statement should we check?"
          : fr
            ? "Pourquoi ce service compte-t-il ? (facultatif)"
            : "Why does this service matter? (optional)"}
        <textarea
          name="reason"
          rows={3}
          required={correction}
          maxLength={180}
          placeholder={fr ? "180 caractères maximum" : "Up to 180 characters"}
        />
      </label>
      <input name="fax" type="hidden" defaultValue="" />
      <small>
        {fr
          ? "Sans compte. L’équipe peut consulter votre proposition pendant 90 jours. Aucun suivi ne démarre à l’envoi."
          : "No account needed. The team can review your submission for 90 days. Monitoring requires a separate review."}
      </small>
      {demo && (
        <p>
          {fr
            ? "Démo locale. L’envoi est désactivé."
            : "Local demo. Submissions are disabled."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="btn-pill btn-accent" disabled={busy || demo}>
        {busy
          ? fr
            ? "Envoi…"
            : "Sending…"
          : fr
            ? "Envoyer la proposition"
            : "Send suggestion"}
      </button>
    </form>
  );
}
