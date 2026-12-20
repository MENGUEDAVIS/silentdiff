import { changeAreas, classifyChangeAreas } from "@/domain/change-territory";
import { areaName } from "@/i18n/reading-scope";
import { changeSummary } from "@/domain/change-summary";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requestSession } from "@/application/request-session";
import { loadConfig } from "@/config";
import { sampleChange } from "@/application/demo-change";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { displayDate } from "@/i18n/workspace";
import { authDestination } from "@/application/auth-destination";
import { isLocale } from "@/i18n/messages";
import {
  readingChoicePath,
  resolveReadingQuery,
} from "@/application/before-you-agree";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "fr" ? "Détail du changement" : "Change details",
    robots: { index: false, follow: false },
  };
}

function readingLink(sourceUrl: string, locale: "en" | "fr") {
  const result = resolveReadingQuery(sourceUrl);
  if (result.kind !== "choices" || result.choices.length !== 1) return null;
  const [choice] = result.choices;
  if (!choice || (!choice.document && choice.slug !== "atelier-lumen"))
    return null;
  const href = readingChoicePath(locale, choice);
  return (
    <p>
      <Link href={href}>
        {locale === "fr" ? "Voir les conditions" : "Review terms"}
      </Link>
    </p>
  );
}

interface ChangePageProps {
  searchParams: Promise<{ page?: string }>;
  params: Promise<{ locale: string; id: string }>;
}

export default async function ChangeDetailPage({
  params,
  searchParams,
}: ChangePageProps) {
  const { locale, id } = await params;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";
  const config = loadConfig();
  const path = `/${safeLocale}/app/changes/${id}`;
  const session = await requestSession(config);
  if (!session) {
    const next = authDestination(path, safeLocale);
    redirect(
      `/${safeLocale}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`,
    );
  }
  if (session.role !== "user") notFound();
  const change = config.demoMode
    ? sampleChange(id)
    : await getRuntimePostgresRepository().changes.findForUser(
        session.userId,
        id,
      );
  if (!change) notFound();
  const { diff } = change;
  const areas = changeAreas(diff);
  const territory = areas[0];
  const country =
    territory && !config.demoMode
      ? (
          await getRuntimePostgresRepository().readingProfiles.get(
            session.userId,
          )
        ).country
      : undefined;
  const other = classifyChangeAreas(areas, country) === "other";
  const pageSize = 200;
  const pages = Math.ceil(diff.lines.length / pageSize);
  const requested = Number((await searchParams).page);
  const page =
    Number.isSafeInteger(requested) && requested > 0 && requested <= pages
      ? requested
      : Math.max(
          1,
          Math.floor(
            diff.lines.findIndex((line) => line.kind !== "context") / pageSize,
          ) + 1,
        );
  const aiSummary =
    change.summaries[safeLocale === "fr" ? "frReview" : "enReview"] &&
    change.summaries[safeLocale];
  const summary = aiSummary ?? changeSummary(diff, safeLocale);
  return (
    <main
      className="container change-detail-page"
      style={{ maxWidth: 940, overflowWrap: "anywhere" }}
    >
      <Link
        href={`/${safeLocale}/app?tab=changes`}
        style={{ fontSize: "0.875rem", fontWeight: 600 }}
      >
        {isFr ? "← Tous les changements" : "← All changes"}
      </Link>
      <div style={{ margin: "18px 0 8px" }}>
        {config.demoMode && (
          <span className="badge badge-warn">Simulation</span>
        )}{" "}
        <time dateTime={change.detectedAt}>
          {displayDate(change.detectedAt, safeLocale)}
        </time>
      </div>
      <h1
        style={{
          margin: "0 0 12px",
          fontSize: "1.875rem",
          letterSpacing: "-0.025em",
        }}
      >
        {change.companyName} ·{" "}
        {config.demoMode && isFr ? "Tarifs" : change.documentTitle}
      </h1>
      {territory && (
        <p>
          <span className="badge badge-blue">
            {areaName(territory, safeLocale)}
          </span>{" "}
          {other &&
            country &&
            (isFr
              ? `Ce passage concerne un autre territoire que celui de votre profil (${areaName(country, safeLocale)}).`
              : `This section covers a different territory from the one in your profile (${areaName(country, safeLocale)}).`)}
        </p>
      )}
      <p>
        {config.demoMode ? (
          change.sourceUrl
        ) : (
          <a href={change.sourceUrl} rel="noopener noreferrer" target="_blank">
            {change.sourceUrl} ↗
          </a>
        )}
      </p>
      {config.flags.enableBeforeYouAgree
        ? readingLink(change.sourceUrl, safeLocale)
        : null}
      <section className="change-brief">
        <h2>
          {aiSummary
            ? isFr
              ? "Résumé par l’IA"
              : "AI summary"
            : isFr
              ? "En bref"
              : "At a glance"}
        </h2>
        <p>{summary}</p>
      </section>
      <p>
        {isFr ? "Version précédente du " : "Previous version from "}
        {displayDate(change.oldDate, safeLocale)} ·{" "}
        <strong>
          +{diff.addedCount} / −{diff.removedCount}
        </strong>
      </p>

      <details
        open={
          Number.isSafeInteger(requested) && requested > 0 && requested <= pages
        }
      >
        <summary
          style={{ cursor: "pointer", fontWeight: 700, marginBottom: 12 }}
        >
          {isFr
            ? "Comparaison exacte ligne par ligne"
            : "Exact line-by-line comparison"}
        </summary>
        <div
          style={{
            border: "1px solid var(--border-default)",
            borderRadius: 10,
            overflow: "hidden",
          }}
        >
          {diff.lines
            .slice((page - 1) * pageSize, page * pageSize)
            .map((line, idx) => (
              <div
                key={idx}
                className="diff-line"
                style={{
                  display: "grid",
                  padding: "8px 10px",
                  borderBottom: "1px solid var(--border-hairline)",
                  fontSize: "0.875rem",
                  background:
                    line.kind === "added"
                      ? "var(--hl-add-bg)"
                      : line.kind === "removed"
                        ? "var(--hl-del-bg)"
                        : "transparent",
                  color:
                    line.kind === "added"
                      ? "var(--hl-add-text)"
                      : line.kind === "removed"
                        ? "var(--hl-del-text)"
                        : "var(--text-secondary)",
                }}
              >
                <span className="mono">{line.oldLineNumber ?? ""}</span>
                <span className="mono">{line.newLineNumber ?? ""}</span>
                <span className="mono" style={{ fontWeight: 700 }}>
                  {line.kind === "added"
                    ? "+"
                    : line.kind === "removed"
                      ? "-"
                      : " "}
                </span>
                <span>{line.text}</span>
              </div>
            ))}
        </div>

        {pages > 1 && (
          <nav
            style={{ display: "flex", gap: 12, marginTop: 16 }}
            aria-label={isFr ? "Pages de la comparaison" : "Comparison pages"}
          >
            {page > 1 && (
              <Link href={`${path}?page=${page - 1}`}>
                {isFr ? "← Précédente" : "← Previous"}
              </Link>
            )}
            {page} / {pages}
            {page < pages && (
              <Link href={`${path}?page=${page + 1}`}>
                {isFr ? "Suivante →" : "Next →"}
              </Link>
            )}
          </nav>
        )}
      </details>
      <details
        style={{
          marginTop: 24,
          borderTop: "1px solid var(--border-default)",
          paddingTop: 14,
        }}
      >
        <summary
          style={{
            cursor: "pointer",
            fontWeight: 600,
            fontSize: "0.875rem",
            color: "var(--text-secondary)",
          }}
        >
          {isFr
            ? "Preuves techniques et métadonnées SHA-256"
            : "Technical evidence & SHA-256 metadata"}
        </summary>
        <div
          className="mono evidence-metadata"
          style={{
            marginTop: 10,
            fontSize: "0.8125rem",
            color: "var(--text-secondary)",
          }}
        >
          <div>
            {isFr ? "Avant" : "Before"} · SHA-256 {diff.oldSha256}
          </div>
          <div>
            {isFr ? "Après" : "After"} · SHA-256 {diff.newSha256}
          </div>
        </div>
      </details>
    </main>
  );
}
