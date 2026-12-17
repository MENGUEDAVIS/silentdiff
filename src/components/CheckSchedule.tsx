import type { LiveSubscription } from "@/application/runtime-state";
import type { Locale } from "@/i18n/messages";
import { displayDate } from "@/i18n/workspace";

export function CheckSchedule({
  watch,
  locale,
  renderedAt,
  disabled,
}: {
  watch: LiveSubscription;
  locale: Locale;
  renderedAt: string;
  disabled: boolean;
}) {
  const fr = locale === "fr";
  const now = Date.parse(renderedAt);
  const active =
    !disabled &&
    watch.monitoringStatus !== "paused" &&
    (watch.status === "active" || watch.status === "expiring") &&
    Date.parse(watch.expiresAt) > now;
  const retry = watch.lastFailedAt;
  const next = watch.nextCheckAt;
  const overdue = next && Date.parse(next) + 15 * 60_000 < now;
  return (
    <div className="check-schedule">
      <div>
        {fr ? "Dernière lecture réussie" : "Last successful check"} ·{" "}
        {displayDate(watch.lastCheckedAt, locale)}
      </div>
      {active && retry && (
        <div className="watch-warning" role="status">
          {fr ? "Lecture impossible" : "Check failed"} ·{" "}
          {displayDate(retry, locale)}.{" "}
          {fr
            ? "Dernière version fiable conservée."
            : "Last reliable version kept."}
        </div>
      )}
      {active &&
        (next ? (
          <div className={overdue ? "watch-warning" : undefined}>
            {overdue
              ? fr
                ? "Vérification en retard depuis"
                : "Check overdue since"
              : retry
                ? fr
                  ? "Nouvel essai estimé le"
                  : "Retry expected around"
                : fr
                  ? "Prochaine vérification estimée le"
                  : "Next check expected around"}{" "}
            {displayDate(next, locale)}
          </div>
        ) : (
          <div>
            {watch.lastCheckedAt
              ? fr
                ? "Le suivi expire avant la prochaine lecture. Renouvelez-le pour continuer."
                : "This watch expires before the next check. Renew it to continue."
              : fr
                ? "Première lecture en attente."
                : "Waiting for the first check."}
          </div>
        ))}
    </div>
  );
}
