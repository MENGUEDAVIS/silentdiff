"use client";
import { useState } from "react";
import { z } from "zod";
import { requestApi } from "./api";
import { areaName } from "@/i18n/reading-scope";
import type { Locale } from "@/i18n/messages";
const result = z.object({
  lines: z.array(z.object({ id: z.string(), text: z.string() })),
});
export function ExplainBrief({
  domain,
  version,
  locale,
  titles,
}: {
  domain: string;
  version: string;
  locale: Locale;
  titles: { id: string; title: string; areas: string[] }[];
}) {
  const fr = locale === "fr";
  const [pending, setPending] = useState(false);
  const [lines, setLines] = useState<z.infer<typeof result>["lines"]>();
  async function explain() {
    setPending(true);
    try {
      setLines(
        (
          await requestApi("/api/app/company-brief", result, "POST", {
            domain,
            version,
            locale,
          })
        ).lines,
      );
    } catch {
      setLines([]);
    } finally {
      setPending(false);
    }
  }
  if (lines)
    return (
      <div role="status">
        {lines.length ? (
          <>
            <strong>
              {fr ? "En bref · résumé par IA" : "At a glance · AI summary"}
            </strong>
            <ul>
              {titles.map(({ id, title, areas }) => {
                const line = lines.find((l) => l.id === id);
                return line ? (
                  <li key={id}>
                    <a
                      href={`#clause-${id}`}
                      onClick={() => {
                        const clause = document.getElementById("clause-" + id);
                        if (clause instanceof HTMLDetailsElement)
                          clause.open = true;
                      }}
                    >
                      {title}
                    </a>
                    {areas.length > 0
                      ? " · " + areas.map((a) => areaName(a, locale)).join(", ")
                      : ""}{" "}
                    · {line.text}
                  </li>
                ) : null;
              })}
            </ul>
            <p>
              {fr
                ? "Vérifiez les conditions dans les passages ci-dessous avant de décider."
                : "Check the conditions in the passages below before deciding."}
            </p>
          </>
        ) : (
          <p>
            {fr
              ? "Résumé indisponible. Vous pouvez lire les extraits ci-dessous."
              : "Summary unavailable. You can still read the passages below."}
          </p>
        )}
      </div>
    );
  return (
    <div>
      <button
        type="button"
        className="btn-pill btn-outline"
        disabled={pending}
        onClick={explain}
      >
        {pending
          ? fr
            ? "Lecture en cours…"
            : "Reading…"
          : fr
            ? "Résumer les clauses en français"
            : "Summarize the terms in English"}
      </button>
      <p>
        {fr
          ? "Les extraits publics seront envoyés à Amazon Bedrock pour cette synthèse."
          : "These public excerpts will be sent to Amazon Bedrock for this summary."}
      </p>
    </div>
  );
}
