"use client";
import { categories, states } from "@/i18n/suggestions";
import { useState } from "react";
import { inboxSchema, type Inbox, type Review } from "@/domain/suggestions";
import { cameroon } from "@/data/cameroon";
import type { Locale } from "@/i18n/messages";
import { requestApi } from "./api";
import styles from "./Suggestions.module.css";

const endpoint = "/api/admin/suggestions";

export function AdminSuggestions({ locale }: { locale: Locale }) {
  const fr = locale === "fr";
  const language = fr ? 0 : 1;
  const [inbox, setInbox] = useState<Inbox>();
  const [page, setPage] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function refresh(next: number, change?: Review) {
    setBusy(true);
    setFailed(false);
    try {
      if (change) {
        const response = await fetch(endpoint, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(change),
          signal: AbortSignal.timeout(15000),
        });
        if (response.status !== 204) throw Error("Review unavailable");
      }
      setInbox(await requestApi(endpoint + "?page=" + next, inboxSchema));
      setPage(next);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.panel}>
      <h2>
        {fr ? "Propositions et corrections" : "Suggestions and corrections"}
      </h2>
      <p>
        {fr
          ? "Les noms et domaines sont déclaratifs. Vérifiez chaque source. Approuver ne publie rien et ne lance aucune collecte."
          : "Names and domains are unverified. Check each source. Approval does not publish content or start collection."}
      </p>
      <button
        className="btn-pill btn-outline"
        disabled={busy}
        onClick={() => refresh(0)}
      >
        {busy
          ? fr
            ? "Chargement…"
            : "Loading…"
          : inbox
            ? fr
              ? "Actualiser"
              : "Refresh"
            : fr
              ? "Voir les propositions"
              : "View submissions"}
      </button>
      {failed && (
        <p role="alert">
          {fr
            ? "Action non confirmée. Actualisez la liste avant de réessayer."
            : "Action unconfirmed. Refresh the list before trying again."}
        </p>
      )}
      {inbox && (
        <>
          {!inbox.rows.length && (
            <p role="status">
              {fr
                ? "Aucune proposition sur cette page."
                : "No submissions on this page."}
            </p>
          )}
          {inbox.rows.map((row) => {
            const button = (state: Review["state"], text: string) => (
              <button
                disabled={busy}
                className="btn-pill btn-outline"
                onClick={() => refresh(page, { id: row.id, state })}
              >
                {text}
              </button>
            );
            return (
              <article key={row.id}>
                <small>
                  {row.created} ·{" "}
                  {row.kind === "company"
                    ? fr
                      ? "Proposition"
                      : "Suggestion"
                    : "Correction"}{" "}
                  · {states[row.state][language]}
                </small>
                <h3>
                  {row.name} · {row.country}
                  {row.category && " · " + categories[row.category][language]}
                </h3>
                {row.website && <code>{row.website}</code>}
                {row.reason && <p>{row.reason}</p>}
                {row.source && (
                  <p>
                    {fr ? "Source associée" : "Linked source"} ·{" "}
                    {cameroon.find((c) => c.id === row.source)?.name}
                  </p>
                )}
                <div className={styles.actions}>
                  {row.state === "review" ? (
                    <>
                      {button("approved", fr ? "Approuver" : "Approve")}
                      {button("rejected", fr ? "Refuser" : "Reject")}
                    </>
                  ) : (
                    button(
                      "review",
                      row.state === "submitted"
                        ? fr
                          ? "Examiner"
                          : "Review"
                        : fr
                          ? "Réexaminer"
                          : "Reopen",
                    )
                  )}
                </div>
                {row.state === "approved" &&
                  row.kind === "company" &&
                  row.country === "CM" &&
                  !row.source &&
                  inbox.sources.length > 0 && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const source = new FormData(e.currentTarget).get(
                          "source",
                        );
                        if (typeof source === "string")
                          void refresh(page, {
                            id: row.id,
                            state: "active",
                            source,
                          });
                      }}
                    >
                      <label>
                        {fr
                          ? "Associer une source déjà suivie"
                          : "Link an existing monitored source"}
                        <select name="source" required defaultValue="">
                          <option value="">
                            {fr
                              ? "Choisir la source vérifiée"
                              : "Choose the verified source"}
                          </option>
                          {cameroon
                            .filter((c) => inbox.sources.includes(c.id))
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button className="btn-pill btn-outline" disabled={busy}>
                        {fr ? "Confirmer l’association" : "Confirm link"}
                      </button>
                    </form>
                  )}
              </article>
            );
          })}
          <div className={styles.actions}>
            {page > 0 && (
              <button
                className="btn-pill btn-outline"
                disabled={busy}
                onClick={() => refresh(page - 1)}
              >
                {fr ? "Précédent" : "Previous"}
              </button>
            )}
            {inbox.more && (
              <button
                className="btn-pill btn-outline"
                disabled={busy}
                onClick={() => refresh(page + 1)}
              >
                {fr ? "Suivant" : "Next"}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
