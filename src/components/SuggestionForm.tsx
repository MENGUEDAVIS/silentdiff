import type { Locale } from "@/i18n/messages";
import { countryOptions } from "@/i18n/reading-precision";
import { SuggestionFields } from "./SuggestionFields";
import { loadConfig } from "@/config";

export function SuggestionForm({ locale }: { locale: Locale }) {
  return (
    <SuggestionFields
      locale={locale}
      countries={countryOptions(locale)}
      demo={loadConfig().demoMode}
    />
  );
}
