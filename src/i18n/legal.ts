import type { Locale } from "@/i18n/messages";

export const LEGAL_PAGES = ["terms", "privacy", "cookies"] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];

export const HOSTED_SERVICE = {
  operator: "The Web Intelligence Lab",
  contact: "davis@neftransit.net",
  domain: "silentdiff.ndjanajerry.com",
  revision: "2026-12-20",
} as const;

export const LEGAL_TITLES = {
  fr: {
    terms: "Conditions générales d’utilisation",
    privacy: "Politique de confidentialité",
    cookies: "Cookies et stockage local",
  },
  en: {
    terms: "Terms of use",
    privacy: "Privacy policy",
    cookies: "Cookies and local storage",
  },
} satisfies Record<Locale, Record<LegalPage, string>>;

export type LegalDocuments = Record<
  LegalPage,
  {
    intro: string;
    sections: readonly {
      id: string;
      title: string;
      paragraphs: readonly string[];
      details?: readonly (readonly [string, string])[];
      links?: readonly (readonly [string, string])[];
    }[];
  }
>;
