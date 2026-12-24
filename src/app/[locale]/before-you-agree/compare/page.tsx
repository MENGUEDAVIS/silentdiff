import Link from "next/link";
import { notFound } from "next/navigation";
import { loadConfig } from "@/config";
import { isLocale } from "@/i18n/messages";
import { compareLabel, moneyGuide } from "@/i18n/mobile-money";
import styles from "./guide.module.css";

export const dynamic = "force-dynamic";
export default async function Compare({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale) || !loadConfig().flags.enableBeforeYouAgree) notFound();
  const copy = moneyGuide(locale);
  return (
    <main className={styles.guide}>
      <nav>
        <Link href={`/${locale}/before-you-agree`}>← {copy.back}</Link>
        <Link
          href={`/${locale === "fr" ? "en" : "fr"}/before-you-agree/compare`}
        >
          {locale === "fr" ? "English" : "Français"}
        </Link>
      </nav>
      <small>{copy.date}</small>
      <h1>{copy.title}</h1>
      <p>{copy.intro}</p>
      <details open>
        <summary>
          {locale === "fr"
            ? "Recharge OM Mastercard débitée, carte non créditée"
            : "OM Mastercard top-up debited but not credited"}
        </summary>
        <p>{copy.cardHelp.text}</p>
        <a href={copy.cardHelp.href} target="_blank" rel="noreferrer">
          {copy.cardHelp.label} ↗
        </a>
      </details>
      <h2>{compareLabel[locale]}</h2>
      {copy.cases.map(({ title, orange, mtn }, i) => (
        <details key={title} open={i === 0}>
          <summary>{title}</summary>
          <div className={styles.grid}>
            {[orange, mtn].map((item, index) => (
              <section key={item.href}>
                <h3>{index === 0 ? "Orange Money" : "MTN MoMo"}</h3>
                <p>{item.text}</p>
                <a href={item.href} target="_blank" rel="noreferrer">
                  {item.label} ↗
                </a>
              </section>
            ))}
          </div>
        </details>
      ))}
      <h2>{copy.template}</h2>
      <blockquote>{copy.message}</blockquote>
      <p>{copy.note}</p>
      {copy.extras.map((item) => (
        <p key={item.href}>
          <a href={item.href} target="_blank" rel="noreferrer">
            {item.label} ↗
          </a>{" "}
          {item.text}
        </p>
      ))}
    </main>
  );
}
