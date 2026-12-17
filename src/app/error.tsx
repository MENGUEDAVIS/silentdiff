"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { localeFromPath } from "@/i18n/messages";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const locale = localeFromPath(usePathname());
  const fr = locale === "fr";
  return (
    <main
      className="container"
      style={{
        minHeight: "85vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "48px 24px",
      }}
    >
      <svg
        width="140"
        height="140"
        viewBox="0 0 140 140"
        fill="none"
        aria-hidden="true"
        style={{ marginBottom: 20 }}
      >
        <circle
          cx="70"
          cy="70"
          r="60"
          stroke="var(--accent-border)"
          strokeWidth="1.5"
          strokeDasharray="4 6"
        />
        <circle
          cx="70"
          cy="70"
          r="34"
          stroke="var(--accent-border)"
          strokeWidth="1.5"
        />
        <path
          d="M54 54 L86 86 M86 54 L54 86"
          stroke="var(--accent)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>

      <span className="badge badge-warn mono" style={{ marginBottom: 12 }}>
        {fr ? "Erreur de chargement" : "Loading error"}
      </span>
      <h1
        style={{
          margin: "0 0 10px",
          fontSize: "clamp(1.625rem, 3vw, 2.25rem)",
          letterSpacing: "-0.025em",
        }}
      >
        {fr
          ? "Impossible d’afficher cette page."
          : "This page could not be displayed."}
      </h1>
      <p
        style={{
          margin: "0 0 24px",
          color: "var(--text-secondary)",
          maxWidth: 460,
        }}
      >
        {fr
          ? "Réessayez dans quelques instants ou revenez à l’accueil."
          : "Try again in a moment or return to the home page."}
      </p>
      <div
        style={{
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          justifyContent: "center",
        }}
      >
        <button type="button" onClick={reset} className="btn-pill btn-accent">
          {fr ? "Réessayer" : "Try again"}
        </button>
        <Link href={`/${locale}`} className="btn-pill btn-outline">
          {fr ? "Retour à l’accueil" : "Back to home"}
        </Link>
      </div>
    </main>
  );
}
