import { cameroon } from "@/data/cameroon";
import type { Locale } from "@/i18n/messages";

export function regionalId(value: unknown) {
  return cameroon.find((source) => source.id === value)?.id;
}

export function observatoryPath(locale: Locale, id?: string) {
  const route = locale === "fr" ? "/fr/cameroun" : "/en/cameroon";
  const known = regionalId(id);
  return known ? `${route}?alert=${known}` : route;
}
