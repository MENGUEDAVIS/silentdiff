import Link from "next/link";
import { isLocale } from "@/i18n/messages";

export const metadata = {
  robots: { index: false, follow: false },
};

interface LoginPageProps {
  params: Promise<{ locale: string }>;
}

export default async function LoginPage({ params }: LoginPageProps) {
  const { locale } = await params;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";

  return (
    <main className="container" style={{ maxWidth: 460, padding: "72px 24px" }}>
      <Link href={`/${safeLocale}`} style={{ fontSize: "0.875rem", fontWeight: 600 }}>
        {isFr ? "← Retour à SilentDiff" : "← Back to SilentDiff"}
      </Link>
      <h1 style={{ margin: "18px 0 8px", fontSize: "1.75rem" }}>
        {isFr ? "Connexion sans mot de passe" : "Passwordless sign in"}
      </h1>
      <p style={{ color: "var(--text-secondary)", margin: "0 0 24px" }}>
        {isFr
          ? "Entrez votre adresse email pour recevoir un lien de connexion à usage unique et activer vos suivis."
          : "Enter your email address to receive a single-use sign-in link and activate your monitors."}
      </p>
      <form method="post" action="/api/auth/request-link">
        <label htmlFor="login-email" style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
          {isFr ? "Adresse email" : "Email address"}
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          required
          placeholder="you@example.com"
          style={{
            width: "100%",
            padding: "12px 14px",
            borderRadius: 10,
            border: "1.5px solid var(--border-default)",
            marginBottom: 14,
          }}
        />
        <button type="submit" className="btn-pill btn-accent" style={{ width: "100%", padding: "12px 18px" }}>
          {isFr ? "Envoyer le lien de connexion" : "Send sign-in link"}
        </button>
      </form>
    </main>
  );
}
