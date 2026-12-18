export type Locale = "en" | "fr";

export const SUPPORTED_LOCALES: readonly Locale[] = ["en", "fr"] as const;

export function isLocale(value: string): value is Locale {
  return value === "en" || value === "fr";
}

export function localeFromPath(pathname: string): Locale {
  return pathname.split("/")[1] === "fr" ? "fr" : "en";
}

export interface Messages {
  readonly seo: {
    readonly title: string;
    readonly description: string;
    readonly imageAlt: string;
  };
  readonly nav: {
    readonly explore: string;
    readonly beforeYouAgree: string;
    readonly howItWorks: string;
    readonly docs: string;
    readonly github: string;
    readonly login: string;
    readonly startFree: string;
  };
  readonly hero: {
    readonly eyebrow: string;
    readonly titleStart: string;
    readonly titleAccent: string;
    readonly subtitle: string;
    readonly domainLabel: string;
    readonly domainPlaceholder: string;
    readonly topicsLabel: string;
    readonly topicsHint: string;
    readonly discoverCta: string;
    readonly directUrlPrompt: string;
    readonly directUrlCta: string;
    readonly freeNote: string;
  };
  readonly features: {
    readonly kicker: string;
    readonly title: string;
    readonly items: readonly {
      readonly title: string;
      readonly body: string;
    }[];
  };
  readonly developers: {
    readonly kicker: string;
    readonly title: string;
    readonly body: string;
    readonly docsCta: string;
    readonly githubCta: string;
  };
  readonly footer: {
    readonly disclaimer: string;
  };
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    seo: {
      title: "SilentDiff: The web changes. Stay ahead.",
      imageAlt:
        "SilentDiff. See what changed, line by line. A magnifying glass highlights a removal and an addition in a document about terms, pricing and privacy.",
      description:
        "Follow the companies you rely on. Get notified when their terms of service, privacy policies, pricing, or documentation change.",
    },
    nav: {
      explore: "Explore",
      beforeYouAgree: "Before You Agree",
      howItWorks: "How it works",
      docs: "Documentation",
      github: "GitHub",
      login: "Log in",
      startFree: "Start for free",
    },
    hero: {
      eyebrow: "Open-source web transparency",
      titleStart: "The web changes. ",
      titleAccent: "Stay ahead.",
      subtitle:
        "Follow the companies you rely on. Get notified when their terms, privacy policies, pricing, or documentation change.",
      domainLabel: "Which company would you like to follow?",
      domainPlaceholder:
        "Enter a company domain, such as stripe.com or openai.com",
      topicsLabel: "What matters to you?",
      topicsHint:
        "Pick up to two topics. SilentDiff finds verified official pages for you.",
      discoverCta: "Start for free",
      directUrlPrompt: "Already have an exact link?",
      directUrlCta: "Use a direct document URL",
      freeNote: "Free monitoring with manual renewal",
    },
    features: {
      kicker: "How it works",
      title: "Every change comes with evidence.",
      items: [
        {
          title: "Discover automatically.",
          body: "Enter a company domain and select what matters. SilentDiff locates official terms, privacy policies, pricing, and documentation without guessing URLs.",
        },
        {
          title: "Monitor continuously.",
          body: "Public documents are checked on a predictable schedule with shared monitors and immutable snapshots.",
        },
        {
          title: "Understand changes.",
          body: "Review plain-language summaries backed by exact before and after passages, plus a full line-by-line diff whenever you need it.",
        },
      ],
    },
    developers: {
      kicker: "Open source. Built for transparency.",
      title: "Your infrastructure. Your rules.",
      body: "Are you a developer? Deploy SilentDiff yourself with Docker Compose and Bring Your Own Keys (Context.dev for monitoring, Claude, OpenAI, or Gemini for analysis, and Resend for alerts).",
      docsCta: "Read self-hosting docs",
      githubCta: "View on GitHub",
    },
    footer: {
      disclaimer:
        "SilentDiff is an open-source web monitoring platform. Observed dates are not legal effective dates. Not legal advice.",
    },
  },
  fr: {
    seo: {
      title: "SilentDiff : Le web évolue. Restez informé.",
      imageAlt:
        "SilentDiff. Ce qui change, ligne par ligne. Une loupe montre une suppression et un ajout dans un document sur les CGU, les tarifs et la confidentialité.",
      description:
        "Suivez les entreprises dont vous dépendez. Recevez une alerte lorsque leurs conditions d'utilisation, leurs politiques de confidentialité, leurs tarifs ou leur documentation évoluent.",
    },
    nav: {
      explore: "Explorer",
      beforeYouAgree: "Avant de dire oui",
      howItWorks: "Comment ça marche",
      docs: "Documentation",
      github: "GitHub",
      login: "Connexion",
      startFree: "Commencer gratuitement",
    },
    hero: {
      eyebrow: "Transparence open source du web",
      titleStart: "Le web évolue. ",
      titleAccent: "Restez informé.",
      subtitle:
        "Suivez les entreprises dont vous dépendez. Recevez une alerte lorsque leurs conditions d'utilisation, leurs politiques de confidentialité, leurs tarifs ou leur documentation évoluent.",
      domainLabel: "Quelle entreprise souhaitez-vous suivre ?",
      domainPlaceholder:
        "Entrez un domaine d'entreprise, comme stripe.com ou openai.com",
      topicsLabel: "Qu'est-ce qui compte pour vous ?",
      topicsHint:
        "Choisissez jusqu'à deux thèmes. SilentDiff recherche pour vous les pages officielles vérifiées.",
      discoverCta: "Commencer gratuitement",
      directUrlPrompt: "Vous avez déjà le lien exact ?",
      directUrlCta: "Utiliser une URL directe",
      freeNote: "Suivi gratuit avec renouvellement manuel",
    },
    features: {
      kicker: "Comment ça marche",
      title: "Chaque changement est accompagné de ses preuves.",
      items: [
        {
          title: "Découverte automatique.",
          body: "Entrez un domaine d'entreprise et sélectionnez vos thèmes. SilentDiff identifie les conditions, la confidentialité, les tarifs et la documentation sans inventer d'URL.",
        },
        {
          title: "Surveillance continue.",
          body: "Les documents publics sont vérifiés à fréquence régulière avec des moniteurs mutualisés et des captures immuables.",
        },
        {
          title: "Compréhension claire.",
          body: "Lisez un résumé en langage simple appuyé sur les passages exacts avant et après, avec le diff complet ligne par ligne accessible en un clic.",
        },
      ],
    },
    developers: {
      kicker: "Open source. Conçu pour la transparence.",
      title: "Votre infrastructure. Vos règles.",
      body: "Vous êtes développeur ? Déployez SilentDiff chez vous avec Docker Compose et vos propres clés (Context.dev pour la surveillance, Claude, OpenAI ou Gemini pour l'analyse, et Resend pour les alertes).",
      docsCta: "Lire la documentation",
      githubCta: "Voir sur GitHub",
    },
    footer: {
      disclaimer:
        "SilentDiff est une plateforme open source de suivi documentaire. Les dates d'observation ne sont pas des dates d'effet légales. Ne constitue pas un avis juridique.",
    },
  },
};
