"use client";

import { useEffect, useState } from "react";
import type { Locale } from "@/i18n/messages";

export function EditorialShowcase({ locale }: { locale: Locale }) {
  const isFr = locale === "fr";
  const [mode, setMode] = useState<"diff" | "before" | "after">("diff");
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    if (!autoPlay) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;
    const order: readonly ("before" | "diff" | "after")[] = [
      "before",
      "diff",
      "after",
    ];
    const timer = window.setInterval(() => {
      setMode((cur) => {
        const nextIdx = (order.indexOf(cur) + 1) % order.length;
        return order[nextIdx] ?? "diff";
      });
    }, 3400);
    return () => window.clearInterval(timer);
  }, [autoPlay]);

  function pick(next: "diff" | "before" | "after") {
    setAutoPlay(false);
    setMode(next);
  }

  return (
    <div className="editorial-showcase">
      <div className="doc-sheet">
        <div className="doc-sheet-bar">
          <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>
            {isFr
              ? "Northstar Cloud (Simulation), extrait tarifaire"
              : "Northstar Cloud (Simulation), billing clause excerpt"}
          </div>
          <div
            className="version-switch"
            role="group"
            aria-label="Document version"
          >
            <button
              type="button"
              aria-pressed={mode === "diff"}
              onClick={() => pick("diff")}
            >
              {isFr ? "Comparer" : "Compare"}
            </button>
            <button
              type="button"
              aria-pressed={mode === "before"}
              onClick={() => pick("before")}
            >
              {isFr ? "Avant" : "Before"}
            </button>
            <button
              type="button"
              aria-pressed={mode === "after"}
              onClick={() => pick("after")}
            >
              {isFr ? "Après" : "After"}
            </button>
          </div>
        </div>

        <div className="doc-excerpt">
          <h3>
            {isFr
              ? "Section 4.2, Facturation et crédits non utilisés"
              : "Section 4.2, Plan Billing and Unused Credits"}
          </h3>
          {/* Translators can replace text nodes. Keep the inline elements mounted
              so changing versions never inserts against a detached sibling. */}
          <p>
            All paid workspaces are billed monthly in USD unless a written
            annual order applies. The Starter plan is priced at{" "}
            <span className="inline-del" hidden={mode === "after"}>
              $9
            </span>{" "}
            <span className="inline-add" hidden={mode === "before"}>
              $19
            </span>{" "}
            per seat per month and includes 10,000 monthly requests. Unused
            monthly request credits{" "}
            <span className="inline-del" hidden={mode === "after"}>
              roll over for 30 days
            </span>{" "}
            <span className="inline-add" hidden={mode === "before"}>
              expire at the end of each billing cycle
            </span>
            .
          </p>
        </div>
      </div>

      <div className="doc-margin-note">
        <div>
          <span className="badge badge-blue">
            {isFr ? "Résumé en langage clair" : "Plain-language brief"}
          </span>
          <ul className="note-list">
            <li>
              <strong>
                {isFr
                  ? "Hausse du tarif mensuel"
                  : "Monthly seat cost increased"}
              </strong>
              <span>
                {isFr
                  ? "Le forfait Starter passe de 9 $ à 19 $ par mois. Le quota de 10 000 requêtes reste identique."
                  : "Starter seats moved from $9 to $19 per month. The 10,000 request allowance stayed identical."}
              </span>
            </li>
            <li>
              <strong>
                {isFr ? "Fin du report de crédits" : "Credit rollover removed"}
              </strong>
              <span>
                {isFr
                  ? "Les crédits inutilisés expirent à chaque cycle au lieu d'être reportés 30 jours."
                  : "Unused credits now reset each billing cycle instead of carrying over for 30 days."}
              </span>
            </li>
            <li>
              <strong>
                {isFr ? "Ce qui reste incertain" : "What remains unknown"}
              </strong>
              <span>
                {isFr
                  ? "La date d'effet pour les clients existants n'est pas indiquée dans le passage observé."
                  : "The observed passage does not state an effective date for existing customers."}
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
