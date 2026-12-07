import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { loadConfig } from "@/config";
import { computeDeterministicDiff } from "@/domain/diff";
import { loadVerifiedFixture } from "@/fixtures/registry";
import { isLocale } from "@/i18n/messages";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "fr" ? "Comparateur de diff" : "Diff viewer",
    robots: { index: false, follow: false },
  };
}

interface ChangePageProps {
  params: Promise<{ locale: string; id: string }>;
}

export default async function ChangeDetailPage({ params }: ChangePageProps) {
  const { locale } = await params;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );

  if (!session) {
    redirect(`/${safeLocale}/login`);
  }

  const v1 = loadVerifiedFixture("northstar-pricing-v1");
  const v2 = loadVerifiedFixture("northstar-pricing-v2");
  const diff = computeDeterministicDiff(v1.content, v2.content);

  return (
    <main className="container change-detail-page" style={{ maxWidth: 940 }}>
      <Link href={`/${safeLocale}/app`} style={{ fontSize: "0.875rem", fontWeight: 600 }}>
        {isFr ? "← Retour au tableau de bord" : "← Back to workspace"}
      </Link>

      <div style={{ margin: "18px 0 8px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span className="badge badge-warn">
          {isFr ? "Changement tarifaire (Simulation)" : "Pricing change (Simulation)"}
        </span>
        <span style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>
          {v2.observedAtUtc}
        </span>
      </div>

      <h1 style={{ margin: "0 0 12px", fontSize: "1.875rem", letterSpacing: "-0.025em" }}>
        {v2.companyName}: {isFr ? "Tarif Starter modifié et fin du report de crédits" : "Starter price updated and credit rollover removed"}
      </h1>

      <div className="notice-inline" style={{ marginBottom: 24 }}>
        {isFr
          ? "Diff déterministe calculé à partir de captures SHA-256 vérifiées. Ne constitue pas un avis juridique."
          : "Deterministic diff computed from SHA-256 verified snapshots. Not legal advice."}
      </div>

      <h2 style={{ fontSize: "1.125rem", margin: "0 0 12px" }}>
        {isFr ? "Comparaison exacte ligne par ligne" : "Exact line-by-line comparison"}
      </h2>
      <div style={{ border: "1px solid var(--border-default)", borderRadius: 10, overflow: "hidden" }}>
        {diff.lines.map((line, idx) => (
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
              {line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " "}
            </span>
            <span>{line.text}</span>
          </div>
        ))}
      </div>

      <details style={{ marginTop: 24, borderTop: "1px solid var(--border-default)", paddingTop: 14 }}>
        <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: "0.875rem", color: "var(--text-secondary)" }}>
          {isFr ? "Preuves techniques et métadonnées SHA-256" : "Technical evidence & SHA-256 metadata"}
        </summary>
        <div className="mono evidence-metadata" style={{ marginTop: 10, fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
          <div>old_sha256: {diff.oldSha256}</div>
          <div>new_sha256: {diff.newSha256}</div>
          <div>added_lines: {diff.addedCount}, removed_lines: {diff.removedCount}</div>
        </div>
      </details>
    </main>
  );
}
