import type { Locale } from "@/i18n/messages";
import styles from "./WorkspaceShell.module.css";

const icons = {
  watched: "M3 5h18v14H3zM3 9h18M7 13h6m-6 3h3",
  follow: "M12 5v14M5 12h14",
  changes: "M4 6h15l-3-3m3 3-3 3M20 18H5l3-3m-3 3 3 3M4 12h16",
  "before-you-agree":
    "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 9h8m-8 4h5",
  guide: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  profile: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0",
};

export function WorkspaceIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}

export function QuickGuide({
  locale,
  days,
  readingEnabled,
  visit,
}: {
  locale: Locale;
  days: number;
  readingEnabled: boolean;
  visit: (tab: Exclude<keyof typeof icons, "guide">) => void;
}) {
  const fr = locale === "fr";
  const steps = [
    {
      tab: "follow",
      title: fr ? "Choisissez la page à suivre" : "Choose a page to watch",
      body: fr
        ? "Saisissez le domaine du service ou collez un lien public. Vérifiez que la page proposée correspond à votre offre avant de confirmer."
        : "Enter the service’s domain or paste a public link. Check that the page covers your plan before confirming.",
      action: fr ? "Trouver une page" : "Find a page",
    },
    {
      tab: "watched",
      title: fr ? "Vérifiez la première lecture" : "Check the first reading",
      body: fr
        ? `Cette première version sert de référence pour repérer les changements. Le suivi dure ${days} jour${days > 1 ? "s" : ""}. Vous pouvez le renouveler depuis « Mes suivis ».`
        : `The first version gives you a starting point for comparisons. Monitoring runs for ${days} day${days === 1 ? "" : "s"}. Renew it from your watched pages.`,
      action: fr ? "Voir mes suivis" : "View watched pages",
    },
    {
      tab: "profile",
      title: fr ? "Choisissez vos alertes" : "Choose your alerts",
      body: fr
        ? "Vous voulez être prévenu par e-mail ? Activez les alertes et choisissez leur langue dans votre profil. Vous pouvez aussi consulter les changements ici."
        : "Want an email when a page changes? Turn on alerts and choose their language in your profile. You can also check for changes here.",
      action: fr ? "Ouvrir mon profil" : "Open my profile",
    },
    {
      tab: "changes",
      title: fr ? "Comparez les deux versions" : "Compare both versions",
      body: fr
        ? "Quand un texte change, ouvrez le détail pour relire les passages retirés et ajoutés. Si un tarif évolue, vérifiez la date et les offres concernées."
        : "When a page changes, open the details to see the passages removed and added. For a price change, check the date and the plans it affects.",
      action: fr ? "Consulter les changements" : "View changes",
    },
  ] as const;
  return (
    <section className={styles.guide}>
      <h1>
        {fr ? "Suivre les conditions d’un service" : "Watch a service’s terms"}
      </h1>
      {readingEnabled && (
        <aside>
          <WorkspaceIcon name="before-you-agree" />
          <div>
            <strong>
              {fr ? "Une seule question ?" : "Just have a question?"}
            </strong>
            <p>
              {fr
                ? "Demandez par exemple si vous pouvez résilier après l’essai. Cette lecture n’active aucun suivi."
                : "Ask if you can cancel after a trial, for example. This reading won’t start monitoring."}
            </p>
            <button type="button" onClick={() => visit("before-you-agree")}>
              {fr ? "Poser une question" : "Ask a question"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </aside>
      )}
      <ol>
        {steps.map((step, i) => (
          <li key={step.tab}>
            <span aria-hidden="true">{i + 1}</span>
            <div>
              <h2>{step.title}</h2>
              <p>{step.body}</p>
              <button type="button" onClick={() => visit(step.tab)}>
                {step.action} <span aria-hidden="true">→</span>
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
