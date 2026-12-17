import type { Locale } from "@/i18n/messages";

export function GoogleButton({
  locale,
  mode,
  next,
}: {
  locale: Locale;
  mode: "login" | "register" | "link";
  next?: string | null;
}) {
  return (
    <form method="post" action="/api/auth/google/start">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="mode" value={mode} />
      {next && <input type="hidden" name="next" value={next} />}
      <button
        className="google-sign-in"
        type="submit"
        aria-describedby="google-profile-info"
      >
        <img src="/logos/google-sign-in.svg" width={20} height={20} alt="" />
        {locale === "fr" ? "Continuer avec Google" : "Continue with Google"}
      </button>
      <p className="google-profile-info" id="google-profile-info">
        {locale === "fr"
          ? "Google partage votre identifiant, votre adresse vérifiée et, si disponibles, votre nom et votre photo. "
          : "Google shares your ID, verified email and, when available, your name and picture. "}
        <a href={`/${locale}/privacy#google`}>
          {locale === "fr"
            ? "Utilisation de ces données"
            : "How we use this data"}
        </a>
      </p>
    </form>
  );
}
