import type { Locale } from "@/i18n/messages";
export function FootprintLink({ locale }: { locale: Locale }) {
  return (
    <a
      className="btn-pill btn-ink"
      style={{
        minHeight: 44,
        marginBlock: 12,
        whiteSpace: "normal",
        textAlign: "center",
      }}
      href={`/${locale}/footprint`}
      referrerPolicy="no-referrer"
    >
      {locale === "fr"
        ? "Faire mon bilan numérique"
        : "Check my digital footprint"}{" "}
      →
    </a>
  );
}
