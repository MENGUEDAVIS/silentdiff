import Link from "next/link";
import { notFound } from "next/navigation";
import { loadConfig } from "@/config";
import { ThemeToggle } from "@/components/ThemeToggle";
import { RadarLogo } from "@/components/RadarLogo";
import { isLocale, type Locale } from "@/i18n/messages";
import { compareLabel, moneyGuide } from "@/i18n/mobile-money";
import { observatoryPath } from "@/domain/observatory-path";
import { CopyComplaint } from "./CopyComplaint";
import styles from "./guide.module.css";

export const dynamic = "force-dynamic";

type Reference = ReturnType<typeof moneyGuide>["cases"][number]["orange"];

function Source({ item, locale }: { item: Reference; locale: Locale }) {
  return (
    <>
      <p>{item.text}</p>
      <a href={item.href} target="_blank" rel="noreferrer">
        Source · {item.label} ↗
      </a>
      <small>
        {locale === "fr" ? "Consultée le " : "Checked "}
        <time dateTime={item.checked}>
          {new Intl.DateTimeFormat(locale, {
            timeZone: "UTC",
            dateStyle: "medium",
          }).format(new Date(item.checked))}
        </time>
      </small>
    </>
  );
}

export default async function Compare({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale) || !loadConfig().flags.enableBeforeYouAgree) notFound();
  const copy = moneyGuide(locale);
  const fr = locale === "fr";
  return (
    <main className={styles.guide}>
      <nav>
        <Link href={observatoryPath(locale)}>
          <RadarLogo size={22} />
          {fr ? "Observatoire" : "Observatory"}
        </Link>
        <Link
          href={`/${fr ? "en" : "fr"}/before-you-agree/compare`}
          hrefLang={fr ? "en" : "fr"}
        >
          {fr ? "English" : "Français"}
        </Link>
        <ThemeToggle locale={locale} />
      </nav>
      <small className={styles.eyebrow}>{copy.date}</small>
      <h1>{copy.title}</h1>
      <p>{copy.intro}</p>
      <a href="#complaint">
        {fr ? "Préparer une réclamation" : "Prepare a complaint"} ↓
      </a>
      <h2>{compareLabel[locale]}</h2>
      <p className={styles.note}>
        {fr
          ? "Choisissez votre situation. Les explications de SilentDiff renvoient aux textes officiels. Seul votre opérateur peut vérifier une opération."
          : "Choose your situation. SilentDiff’s explanations link to official sources. Only your provider can verify a transaction."}
      </p>
      {copy.cases.map(
        ({ id, title, action, evidence, orange, mtn, related }) => (
          <details key={id}>
            <summary>{title}</summary>
            <div className={styles.steps}>
              <p>
                <strong>{fr ? "Dès maintenant. " : "Act now. "}</strong>
                {action}
              </p>
              <p>
                <strong>{fr ? "À conserver. " : "What to keep. "}</strong>
                {evidence}
              </p>
            </div>
            <div className={styles.grid}>
              {(
                [
                  [
                    "Orange Money",
                    orange,
                    copy.contacts.orange,
                    id === "card" ? "card" : "om",
                  ],
                  ["MTN MoMo", mtn, copy.contacts.mtn, "momo"],
                ] as const
              ).map(
                ([name, item, contact, service]) =>
                  item && (
                    <section key={name}>
                      <h3>{name}</h3>
                      <Source item={item} locale={locale} />
                      {item.href === contact.href ? (
                        <p>{contact.label}</p>
                      ) : (
                        <a href={contact.href} target="_blank" rel="noreferrer">
                          {contact.label} ↗
                        </a>
                      )}
                      <Link
                        prefetch={false}
                        href={observatoryPath(locale, service)}
                      >
                        {fr ? "Veille et alertes" : "Monitoring and alerts"} ·{" "}
                        {name} →
                      </Link>
                    </section>
                  ),
              )}
            </div>
            {related.map((item) => (
              <div className={styles.related} key={item.href}>
                <Source item={item} locale={locale} />
              </div>
            ))}
            <div className={styles.links}>
              <a href="#complaint">
                {fr ? "Voir le modèle" : "See template"} ↓
              </a>
            </div>
          </details>
        ),
      )}
      <h2 id="complaint">{copy.template}</h2>
      <p>
        {fr
          ? "Copiez ce texte, puis adaptez-le dans votre messagerie. N’ajoutez ni code secret, ni mot de passe, ni numéro de carte complet, ni capture de données privées."
          : "Copy the text and edit it in your messaging app. Leave out PINs, passwords, complete card numbers and screenshots containing private data."}
      </p>
      <blockquote>{copy.message}</blockquote>
      <CopyComplaint locale={locale} message={copy.message} />
      <p>{copy.note}</p>
      <p className={styles.note}>
        {fr
          ? "SilentDiff ne reçoit pas votre réclamation et ne rend aucune décision. Pour un avis juridique sur votre situation, adressez-vous à un professionnel qualifié."
          : "SilentDiff does not receive your complaint or decide its outcome. For legal advice about your circumstances, speak with a qualified professional."}
      </p>
      <Link href={`/${locale}/before-you-agree`}>← {copy.back}</Link>
    </main>
  );
}
