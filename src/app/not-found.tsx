import Link from "next/link";

export default function NotFoundPage() {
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
        width="160"
        height="160"
        viewBox="0 0 160 160"
        fill="none"
        aria-hidden="true"
        style={{ marginBottom: 24 }}
      >
        <circle cx="80" cy="80" r="72" stroke="var(--accent-border)" strokeWidth="1.5" strokeDasharray="6 6" />
        <circle cx="80" cy="80" r="48" stroke="var(--accent-border)" strokeWidth="1.5" />
        <circle cx="80" cy="80" r="24" stroke="var(--accent-border)" strokeWidth="1.5" />
        <g style={{ transformOrigin: "80px 80px", animation: "radarSweep 6s linear infinite" }}>
          <path d="M80 80 L80 8 A72 72 0 0 1 131 29 Z" fill="var(--accent)" fillOpacity="0.14" />
          <line x1="80" y1="80" x2="80" y2="8" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
        </g>
        <circle cx="80" cy="80" r="5" fill="var(--accent)" />
        <text x="112" y="54" fill="var(--accent-text)" fontSize="14" fontWeight="700" fontFamily="monospace">
          ?
        </text>
      </svg>

      <span className="badge badge-blue mono" style={{ marginBottom: 12 }}>
        404 · SIGNAL LOST
      </span>
      <h1 style={{ margin: "0 0 10px", fontSize: "clamp(1.75rem, 3.5vw, 2.5rem)", letterSpacing: "-0.03em" }}>
        This page slipped off our radar.
      </h1>
      <p style={{ margin: "0 0 28px", color: "var(--text-secondary)", maxWidth: 460 }}>
        We scanned every arc and found nothing here. Maybe the URL moved, or maybe it never existed.
        Unlike silent policy edits, we actually tell you when something is missing.
      </p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
        <Link href="/en" className="btn-pill btn-accent">
          Back to SilentDiff (EN)
        </Link>
        <Link href="/fr" className="btn-pill btn-outline">
          Retour à l&apos;accueil (FR)
        </Link>
      </div>
    </main>
  );
}
