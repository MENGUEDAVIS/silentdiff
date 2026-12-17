import { useState } from "react";
import { CompanyLogo } from "@/components/CompanyLogo";
import { catalogueIcon, POPULAR_SOURCES } from "@/data/popular-sources";
import type { Locale } from "@/i18n/messages";

export function PopularSourcePicker({
  locale,
  busy,
  existing,
  onImport,
}: {
  locale: Locale;
  busy: boolean;
  existing: ReadonlySet<string>;
  onImport: (urls: string[]) => void;
}) {
  const fr = locale === "fr";
  const [selected, setSelected] = useState<string[]>([]);
  const available = POPULAR_SOURCES.filter(
    (page) => !existing.has(page.sourceUrl),
  );
  const urls = selected.filter((url) => !existing.has(url));
  const all = urls.length === available.length;
  return (
    <details className="notice-inline" style={{ marginBottom: 18 }}>
      <summary style={{ cursor: "pointer" }}>
        <strong>
          {fr ? "Sites et applications populaires" : "Popular sites and apps"}
        </strong>
        {" · "}
        {POPULAR_SOURCES.length - available.length}/{POPULAR_SOURCES.length}{" "}
        {fr ? "pages en base" : "pages registered"}
      </summary>
      <p>
        {fr
          ? "Seules les pages sélectionnées seront publiées. Aucun suivi ne démarre avant le premier abonnement."
          : "Only selected pages will be published. Monitoring starts with the first subscription."}
      </p>
      {available.length ? (
        <>
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={all}
              onChange={() =>
                setSelected(all ? [] : available.map((page) => page.sourceUrl))
              }
            />{" "}
            {fr ? "Tout sélectionner" : "Select all"}
          </label>
          <div style={{ maxHeight: 280, overflowY: "auto", marginBlock: 12 }}>
            {available.map(
              ({ sourceUrl, companyName, documentTitle, domain }) => (
                <div key={sourceUrl} style={{ paddingBlock: 6 }}>
                  <label>
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={urls.includes(sourceUrl)}
                      onChange={(event) =>
                        setSelected(
                          event.currentTarget.checked
                            ? [...urls, sourceUrl]
                            : urls.filter((url) => url !== sourceUrl),
                        )
                      }
                    />{" "}
                    <CompanyLogo icon={catalogueIcon(domain)} size={18} />{" "}
                    <strong>{companyName}</strong> · {documentTitle}
                  </label>{" "}
                  <a
                    href={sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={
                      fr
                        ? `Consulter ${documentTitle}`
                        : `View ${documentTitle}`
                    }
                  >
                    {fr ? "Consulter" : "View"}
                  </a>
                </div>
              ),
            )}
          </div>
          <button
            className="btn-pill btn-accent"
            disabled={busy || !urls.length}
            type="button"
            onClick={() => onImport(urls)}
          >
            {fr ? "Publier la sélection" : "Publish selection"} ({urls.length})
          </button>
        </>
      ) : (
        <span>
          {fr
            ? "Toutes les adresses sont déjà en base."
            : "All URLs are already registered."}
        </span>
      )}
    </details>
  );
}
