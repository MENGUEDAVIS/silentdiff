"use client";
import { useState } from "react";
import type { LibraryDocument, LibraryMode } from "@/db/library";
import type { Locale } from "@/i18n/messages";
import { displayDate } from "@/i18n/workspace";
import { regionLabel } from "@/i18n/before-you-agree-sheet";

const modes = ["auto", "daily", "weekly", "paused"] as const;
export function LibraryPanel({
  items,
  locale,
  busy,
  stopped,
  change,
}: {
  items: readonly LibraryDocument[];
  locale: Locale;
  busy: boolean;
  stopped: boolean;
  change: (id: string, operation: LibraryMode | "refresh") => void;
}) {
  const fr = locale === "fr";
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const filtered = items.filter((item) =>
    (item.title + " " + item.url)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const active = items.filter((item) => item.mode !== "paused");
  const metrics: [string, number][] = [
    ["Sites", new Set(items.map((item) => new URL(item.url).hostname)).size],
    [fr ? "Documents suivis" : "Watched documents", active.length],
    [
      fr ? "Avec abonnés" : "With subscribers",
      active.filter((item) => item.subscribers > 0).length,
    ],
    [
      fr ? "À vérifier" : "Needs attention",
      items.filter((item) => item.failures > 0).length,
    ],
    [
      fr ? "Crédits confirmés" : "Confirmed credits",
      items.reduce((sum, item) => sum + item.used, 0),
    ],
    [
      fr ? "Crédits réservés" : "Reserved credits",
      items.reduce((sum, item) => sum + item.reserved, 0),
    ],
  ];
  const labels = fr
    ? {
        auto: "Automatique",
        daily: "Prioritaire · quotidien",
        weekly: "Hebdomadaire",
        paused: "En pause",
      }
    : {
        auto: "Automatic",
        daily: "Priority · daily",
        weekly: "Weekly",
        paused: "Paused",
      };
  return (
    <div className="library-panel">
      <h2>{fr ? "Bibliothèque documentaire" : "Document library"}</h2>
      <p>
        {fr
          ? "La bibliothèque vérifie les documents publics sans inscrire les visiteurs. La pause concerne uniquement la bibliothèque. Les crédits du mois incluent les vérifications partagées avec les abonnés."
          : "Public documents are checked without subscribing visitors. Pausing the library keeps personal watches running. Monthly credits include checks shared with subscribers."}
      </p>
      <div className="kpi-strip">
        {metrics.map(([label, value]) => (
          <div className="kpi-cell" key={label}>
            <small>{label}</small>
            <strong>{value.toLocaleString(locale)}</strong>
          </div>
        ))}
      </div>
      {items.length === 0 ? (
        <p>
          {fr
            ? "Les premières pages publiques admissibles apparaîtront ici après leur lecture hors démo."
            : "Eligible public pages will appear here after their first reading outside demo mode."}
        </p>
      ) : (
        <>
          <label>
            {fr
              ? "Rechercher un site ou un document"
              : "Find a site or document"}
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(20);
              }}
            />
          </label>
          <p role="status">
            {filtered.length} {filtered.length === 1 ? "document" : "documents"}
          </p>
          {filtered.slice(0, limit).map((item) => (
            <article key={item.id}>
              <h3>
                <a href={item.url} rel="noopener noreferrer" target="_blank">
                  {item.title} ↗
                </a>
              </h3>
              <p>
                {item.url}{" "}
                {item.region && " · " + regionLabel(locale, item.region)}
              </p>
              <p>
                {item.remote
                  ? "Context Monitor"
                  : item.mode === "paused"
                    ? labels.paused
                    : fr
                      ? "Vérification planifiée"
                      : "Scheduled check"}{" "}
                · {item.subscribers} {fr ? "abonnés" : "subscribers"} ·{" "}
                {item.consultations} {fr ? "lectures" : "reads"} ·{" "}
                {item.versions} versions
              </p>
              <p>
                {fr ? "Dernière copie vérifiée" : "Last verified copy"} ·{" "}
                {displayDate(item.checked, locale)}
              </p>
              <p>
                {fr ? "Crédits du mois" : "Monthly credits"} · {item.used}{" "}
                {fr ? "confirmés" : "confirmed"} · {item.reserved}{" "}
                {fr ? "réservés" : "reserved"}
              </p>
              {item.changed && (
                <p>
                  {fr ? "Dernier changement observé" : "Last observed change"} ·{" "}
                  {displayDate(item.changed, locale)}
                </p>
              )}
              {!!item.failures && (
                <p role="status">
                  {fr
                    ? "Lecture impossible. La dernière copie est conservée."
                    : "Check failed. The last copy was kept."}
                </p>
              )}
              <div className="library-actions">
                <label>
                  {fr ? "Surveillance interne" : "Library checks"}
                  <select
                    value={item.mode}
                    disabled={busy}
                    onChange={(e) => {
                      const mode = modes.find((m) => m === e.target.value);
                      if (mode) change(item.id, mode);
                    }}
                  >
                    {modes.map((m) => (
                      <option key={m} value={m}>
                        {labels[m]}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn-pill btn-outline"
                  disabled={
                    busy || stopped || item.mode === "paused" || item.requested
                  }
                  onClick={() => change(item.id, "refresh")}
                >
                  {item.requested
                    ? fr
                      ? "Vérification demandée"
                      : "Check queued"
                    : fr
                      ? "Actualiser"
                      : "Refresh"}
                </button>
              </div>
            </article>
          ))}
          {filtered.length > limit && (
            <button className="bya-more" onClick={() => setLimit(limit + 20)}>
              {fr ? "Afficher la suite" : "Show more"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
