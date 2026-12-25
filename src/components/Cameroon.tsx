"use client";
import type { ReviewCopy, Regulation } from "@/domain/cemac";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cameroon, type Coverage } from "@/data/cameroon";
import { compareLabel } from "@/i18n/mobile-money";
import type { Locale } from "@/i18n/messages";
import styles from "./Cameroon.module.css";

export function Cameroon({
  locale,
  items,
  inferred = false,
  admin = false,
  demo = false,
  stopped = false,
}: {
  locale: Locale;
  items: readonly Coverage[];
  inferred?: boolean;
  admin?: boolean;
  demo?: boolean;
  stopped?: boolean;
}) {
  const fr = locale === "fr";
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  const rows = items;
  const [copies, setCopies] = useState<ReviewCopy[]>([]);
  async function review(ref: Regulation) {
    setCopies([]);
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/admin/regional", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref }),
      });
      if (!response.ok) throw new Error("Review unavailable");
      setCopies(await response.json());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  async function change(id: string, enabled: boolean) {
    if (
      !enabled &&
      !window.confirm(
        fr
          ? "Retirer cette page efface ses publications, ses abonnements régionaux et les alertes en attente. Les suivis personnels restent actifs. Continuer ?"
          : "Removing this page deletes its publications, regional subscriptions and pending alerts. Personal watches stay active. Continue?",
      )
    )
      return;
    setBusy(true);
    setFailed(false);
    try {
      const r = await fetch("/api/admin/regional", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, enabled }),
      });
      if (!r.ok) throw new Error("Unavailable");
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const date = (d: string) =>
    new Date(d).toLocaleDateString(locale, {
      dateStyle: "medium",
      timeZone: "Africa/Douala",
    });
  if (!admin && !rows.length) return null;
  return (
    <section className={styles.panel}>
      <h2>{fr ? "Cameroun · Suivi gratuit" : "Cameroon · Free monitoring"}</h2>
      <p>
        {admin
          ? fr
            ? "Chaque page est vérifiée en commun pour les utilisateurs au Cameroun. Les lectures consomment les crédits de l’instance. Retirer une page ici efface ses publications et abonnements régionaux. Les suivis personnels sont conservés. Seule la publication d’un changement relu peut prévenir les abonnés régionaux."
            : "Shared checks for users in Cameroon use instance credits. Removing a page here deletes its publications and regional subscriptions. Personal watches are kept. Publishing a reviewed change can notify regional subscribers."
          : fr
            ? "Ces pages sont suivies pour vous, sans utiliser votre quota. Retrouvez les changements ici."
            : "These shared pages don’t count toward your limit. Check here for changes."}
      </p>
      {inferred && (
        <p>
          {fr
            ? "Pays estimé d’après votre connexion. Si vous utilisez un autre pays, précisez-le dans votre profil."
            : "Country estimated from your connection. You can set a different country in your profile."}
        </p>
      )}
      {demo && <p>{fr ? "Aperçu de démonstration" : "Demo preview"}</p>}
      {stopped && <p>{fr ? "Vérifications suspendues" : "Checks paused"}</p>}
      <div className={styles.grid}>
        {cameroon.map((c) => {
          const row = rows.find((r) => r.url === c.url);
          if (!row && !admin) return null;
          return (
            <article key={c.id}>
              <a href={c.url} target="_blank" rel="noreferrer">
                {c.name} ↗
              </a>
              <small>
                {!row
                  ? fr
                    ? "Désactivé"
                    : "Off"
                  : row.paused
                    ? fr
                      ? "En pause"
                      : "Paused"
                    : row.failed
                      ? fr
                        ? "Lecture à vérifier"
                        : "Check failed"
                      : row.checked
                        ? (fr ? "Vérifié le " : "Checked ") + date(row.checked)
                        : fr
                          ? "Première lecture en attente"
                          : "First check pending"}
              </small>
              {row?.changed && (
                <strong>
                  {fr ? "Changement détecté le " : "Change detected "}
                  {date(row.changed)}
                </strong>
              )}
              {!!row?.excerpts?.length && (
                <details>
                  <summary>
                    {fr ? "Lire les extraits" : "Read excerpts"}
                  </summary>
                  {row.excerpts.map(({ kind, text }, i) => (
                    <p key={i}>
                      <b>
                        {kind === "added"
                          ? fr
                            ? "Ajout"
                            : "Added"
                          : fr
                            ? "Retrait"
                            : "Removed"}
                      </b>{" "}
                      {text}
                    </p>
                  ))}
                </details>
              )}
              {admin &&
                row?.changed &&
                !!row.excerpts?.length &&
                (row.published ? (
                  <small>{fr ? "Changement publié" : "Published change"}</small>
                ) : (
                  <details key={row.changed}>
                    <summary>
                      {fr
                        ? "Relire avant publication"
                        : "Review before publishing"}
                    </summary>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const fields = new FormData(e.currentTarget);
                        setFailed(false);
                        setBusy(true);
                        try {
                          const response = await fetch("/api/admin/regional", {
                            method: "PUT",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              id: c.id,
                              changed: row.changed,
                              fr: fields.get("fr"),
                              en: fields.get("en"),
                              confirmed: fields.has("confirmed"),
                            }),
                          });
                          if (!response.ok) throw Error("Review failed");
                          router.refresh();
                        } catch {
                          setFailed(true);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <label>
                        Français
                        <textarea
                          name="fr"
                          required
                          minLength={12}
                          maxLength={500}
                        />
                      </label>
                      <label>
                        English
                        <textarea
                          name="en"
                          required
                          minLength={12}
                          maxLength={500}
                        />
                      </label>
                      <label>
                        <input type="checkbox" name="confirmed" required />{" "}
                        {fr
                          ? "J’ai vérifié les deux versions, la portée et l’utilité de ces résumés publics sans données privées."
                          : "I checked both versions, scope and relevance of these public summaries with no private data."}
                      </label>
                      <button
                        type="submit"
                        className="btn-pill btn-ink"
                        disabled={
                          demo || busy || stopped || row.failed || row.paused
                        }
                      >
                        {fr
                          ? "Publier et prévenir les inscrits"
                          : "Publish and notify subscribers"}
                      </button>
                    </form>
                  </details>
                ))}
              {admin && (
                <button
                  className="btn-pill btn-outline"
                  disabled={busy || demo || (!row && stopped)}
                  onClick={() => change(c.id, !row)}
                >
                  {row
                    ? fr
                      ? "Retirer"
                      : "Remove"
                    : fr
                      ? "Activer"
                      : "Enable"}
                </button>
              )}
            </article>
          );
        })}
      </div>
      {admin && (
        <details>
          <summary>
            {fr ? "Retrouver un règlement" : "Find a regulation"}
          </summary>
          <p>
            {fr
              ? "Context vérifie les copies institutionnelles et cherche d’autres PDF si besoin. Jusqu’à quatre lectures et une recherche par clic. Vérifiez la version avant de la citer."
              : "Context checks institutional copies and looks for other PDFs if needed. Up to four reads and one search per click. Verify the version before citing it."}
          </p>
          {(["complaints", "payments"] as const).map((ref) => (
            <button
              key={ref}
              className="btn-pill btn-outline"
              disabled={busy || demo || stopped}
              onClick={() => review(ref)}
            >
              {ref === "complaints" ? "COBAC R-2020/06" : "CEMAC 04/18"}
            </button>
          ))}
          {busy && <p role="status">{fr ? "En cours…" : "Working…"}</p>}
          {copies.map((c) => (
            <p key={c.url}>
              <a href={c.url} target="_blank" rel="noreferrer">
                {new URL(c.url).hostname} ↗
              </a>{" "}
              ·{" "}
              {c.matches
                ? fr
                  ? "Indices concordants, à relire"
                  : "Possible match, check text"
                : fr
                  ? "Texte non confirmé"
                  : "Text unconfirmed"}
            </p>
          ))}
        </details>
      )}
      {failed && (
        <p role="alert">
          {fr
            ? "Opération impossible. Vérifiez la configuration et rechargez la page."
            : "Operation failed. Check settings and reload."}
        </p>
      )}
      <a href={`/${locale}/before-you-agree/compare`}>
        {compareLabel[locale]} →
      </a>
    </section>
  );
}
