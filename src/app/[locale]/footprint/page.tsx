import type { Metadata } from "next";
import { headers, cookies } from "next/headers";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Footprint } from "@/components/Footprint";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { countryHint } from "@/application/country-hint";
import { requestSession } from "@/application/request-session";
import { readingProfiles } from "@/application/reading-profile";
import { publicCheckup } from "@/application/footprint-evidence";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { loadConfig } from "@/config";
import { countryOptions } from "@/i18n/reading-precision";
import { isLocale } from "@/i18n/messages";
import { publicMetadata } from "@/app/public-metadata";

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    ...publicMetadata({
      locale,
      path: "/footprint",
      title:
        locale === "fr" ? "Mon empreinte numérique" : "My digital footprint",
      description:
        locale === "fr"
          ? "Choisissez vos applications et retrouvez leurs documents publics sans créer de compte."
          : "Choose your apps and find their public documents without an account.",
    }),
    referrer: "no-referrer" as const,
  };
}
export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const config = loadConfig();
  const session = await requestSession(config);
  const browser = z.uuid().safeParse((await cookies()).get("sd_bya")?.value);
  const declared =
    session?.role === "user" && config.flags.enableBeforeYouAgree
      ? (await readingProfiles(config, browser.data).get(session.userId))
          .country
      : "";
  const country =
    declared ||
    countryHint(await headers(), !!config.enableCountryHint, declared) ||
    "";
  const other = locale === "fr" ? "en" : "fr";
  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <a href={`/${locale}`} className="brand">
            <RadarLogo />
            SilentDiff
          </a>
          <div style={{ display: "flex", gap: 8 }}>
            <a
              className="btn-pill btn-outline"
              href={`/${other}/footprint`}
              hrefLang={other}
            >
              {other.toUpperCase()}
            </a>
            <ThemeToggle locale={locale} />
          </div>
        </div>
      </header>
      <main>
        <Footprint
          locale={locale}
          country={country}
          countries={countryOptions(locale)}
          canSave={!config.demoMode}
          reading={config.flags.enableBeforeYouAgree}
          services={await publicCheckup(
            locale,
            config.demoMode
              ? undefined
              : getRuntimePostgresRepository().library,
          )}
        />
      </main>
    </>
  );
}
