"use client";
import { useState, useEffect } from "react";
import { z } from "zod";
import { SettingsGroup } from "./SettingsGroup";
import { requestApi, ApiError, problemMessage } from "./api";
import type { Locale } from "@/i18n/messages";

const route = "/api/app/profile/weekly-tips";
const schema = z.object({
  enabled: z.boolean(),
  language: z.enum(["fr", "en"]).nullable(),
  demo: z.boolean(),
  available: z.boolean(),
});
export function WeeklyTipsSettings({ locale }: { locale: Locale }) {
  const fr = locale === "fr";
  const [value, setValue] = useState<z.infer<typeof schema>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [revision, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    requestApi(route, schema)
      .then((result) => {
        if (active) setValue(result);
      })
      .catch((reason) => {
        if (active) setError(problemMessage(reason, locale));
      });
    return () => {
      active = false;
    };
  }, [locale, revision]);
  async function update() {
    if (!value || busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const next = await requestApi(
        route,
        schema,
        "PATCH",
        value.enabled
          ? { enabled: false }
          : { enabled: true, language: locale },
      );
      setValue(next);
      setSaved(true);
    } catch (reason) {
      setError(
        reason instanceof ApiError && reason.code === "EMAIL_NOT_VERIFIED"
          ? fr
            ? "Confirmez votre adresse e-mail pour vous abonner."
            : "Verify your email address to subscribe."
          : problemMessage(reason, locale),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <SettingsGroup
      kind="tips"
      title={fr ? "Conseil de la semaine" : "Weekly tip"}
      value={
        value?.enabled
          ? fr
            ? "Activé"
            : "On"
          : value?.demo
            ? fr
              ? "Démo"
              : "Demo"
            : value
              ? fr
                ? "Désactivé"
                : "Off"
              : undefined
      }
    >
      <p>
        {fr
          ? "Un e-mail par semaine pour mieux lire les conditions des services. Par exemple, comment repérer la date du premier prélèvement après un essai."
          : "One email a week to help you read service terms. For example, how to find the first payment date after a free trial."}
      </p>
      <p>
        {fr
          ? "Le conseil est le même pour tous. Votre abonnement ne change rien aux alertes de suivi."
          : "Everyone gets the same tip. This subscription leaves your monitoring alerts unchanged."}
      </p>
      {value?.enabled && (
        <p>
          {fr ? "Langue des conseils" : "Tip language"} ·{" "}
          {value.language === "fr" ? "Français" : "English"}
        </p>
      )}
      {value ? (
        value.enabled || value.available ? (
          <button
            type="button"
            className={`btn-pill ${value.enabled ? "btn-outline" : "btn-accent"}`}
            onClick={update}
            disabled={busy}
          >
            {busy
              ? fr
                ? "Enregistrement…"
                : "Saving…"
              : value.enabled
                ? fr
                  ? "Me désabonner des conseils"
                  : "Unsubscribe from tips"
                : fr
                  ? "Recevoir les conseils en français"
                  : "Subscribe to tips in English"}
          </button>
        ) : (
          <p>
            {value.demo
              ? fr
                ? "Les abonnements sont désactivés dans la démo."
                : "Subscriptions are disabled in the demo."
              : fr
                ? "Les inscriptions sont momentanément indisponibles."
                : "Sign-ups are temporarily unavailable."}
          </p>
        )
      ) : error ? (
        <button
          className="btn-pill btn-outline"
          type="button"
          onClick={() => retry((v) => v + 1)}
        >
          {fr ? "Réessayer" : "Retry"}
        </button>
      ) : (
        <p role="status">{fr ? "Chargement…" : "Loading…"}</p>
      )}
      {saved && (
        <p role="status">
          {value?.enabled
            ? fr
              ? "Premier conseil dans une semaine."
              : "Your first tip is due in a week."
            : fr
              ? "Vous ne recevrez plus les conseils."
              : "You’ve unsubscribed from tips."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </SettingsGroup>
  );
}
