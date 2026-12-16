"use client";

import { useState } from "react";
import { z } from "zod";
import { ApiError, requestApi } from "@/components/api";
import { savePendingLink } from "@/components/pending-link";
import { DELETION_CODE_MINUTES } from "@/domain/account-deletion";
import type { Locale } from "@/i18n/messages";

function errorMessage(error: unknown, fr: boolean) {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "UNAUTHORIZED":
    case "SIGN_IN_AGAIN":
    case "FORBIDDEN":
      return fr
        ? "Déconnectez-vous puis reconnectez-vous pour faire cette demande."
        : "Sign out and sign in again to make this request.";
    case "DELETION_LIMIT":
      return fr
        ? "Attendez une minute avant de demander un autre code."
        : "Wait one minute before requesting another code.";
    case "DELETION_MAIL_FAILED":
      return fr
        ? "L’envoi a échoué. Réessayez dans une minute ou contactez-nous."
        : "We couldn’t send the code. Try again in a minute or contact us.";
    case "INVALID_DELETION_CODE":
      return fr
        ? "Ce code est incorrect, expiré ou lié à une autre session. Vérifiez-le ou demandez un autre code."
        : "The code is invalid, expired or belongs to another session. Check it or request another one.";
    default:
      return fr
        ? "Impossible de confirmer le résultat. Vérifiez votre compte avant de réessayer."
        : "We could not confirm the result. Check your account before trying again.";
  }
}

export function DeleteAccount({
  locale,
  email,
  disabled,
}: {
  locale: Locale;
  email: string;
  disabled: boolean;
}) {
  const fr = locale === "fr";
  const [sent, setSent] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string>();
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState(false);
  const busy = working || disabled;

  async function submit(action: "request" | "confirm") {
    if (busy) return;
    setWorking(true);
    setError(undefined);
    const remove = action === "confirm";
    try {
      await requestApi(
        "/api/app/account",
        z.object({ ok: z.literal(true) }),
        remove ? "DELETE" : "POST",
        remove ? { code, confirm } : { locale },
      );
      if (remove) {
        savePendingLink(null);
        window.location.replace(`/${locale}/login?info=account_deleted`);
        return;
      }
      setSent(true);
      setCode("");
      setConfirm(false);
    } catch (err) {
      setError(errorMessage(err, fr));
    } finally {
      setWorking(false);
    }
  }

  return (
    <details className="delete-account">
      <summary>{fr ? "Supprimer mon compte" : "Delete my account"}</summary>
      <p>
        {fr
          ? "Vous perdrez définitivement votre profil, vos suivis et l’accès à vos comparaisons. Toutes vos sessions seront fermées. Les documents publics partagés restent disponibles pour les autres abonnés."
          : "You will permanently lose your profile, watches and access to comparisons. All your sessions will end. Shared public documents remain available to other subscribers."}
      </p>
      <p>
        {fr
          ? "Un code de confirmation sera envoyé à "
          : "We will send a confirmation code to "}
        <strong>{email}</strong>.{" "}
        <a href={`/${locale}/privacy#retention`}>
          {fr ? "Quelles données peuvent rester ?" : "What data may remain?"}
        </a>
      </p>
      <button
        className="btn-pill btn-outline"
        type="button"
        disabled={busy}
        onClick={() => submit("request")}
      >
        {sent
          ? fr
            ? "Envoyer un nouveau code"
            : "Send another code"
          : fr
            ? "Envoyer le code de suppression"
            : "Send deletion code"}
      </button>
      {error && (
        <p className="notice-inline is-err" role="alert">
          {error}{" "}
          <a href={`/${locale}/privacy#rights`}>
            {fr ? "Nous contacter" : "Contact us"}
          </a>
        </p>
      )}
      {sent && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit("confirm");
          }}
        >
          <p role="status">
            {fr
              ? `Saisissez le dernier code reçu dans cette session. Il expire dans ${DELETION_CODE_MINUTES} minutes.`
              : `Enter the latest code in this session. It expires in ${DELETION_CODE_MINUTES} minutes.`}
          </p>
          <label htmlFor="delete-code">
            {fr ? "Code de confirmation" : "Confirmation code"}
          </label>
          <input
            id="delete-code"
            className="domain-input"
            required
            autoComplete="one-time-code"
            spellCheck={false}
            autoCapitalize="none"
            disabled={busy}
            value={code}
            onChange={(e) => setCode(e.target.value.trim())}
          />
          <label>
            <input
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
              required
              disabled={busy}
            />{" "}
            {fr
              ? "Je comprends que cette suppression est définitive."
              : "I understand that deletion is permanent."}
          </label>
          <button
            type="submit"
            className="btn-pill"
            disabled={busy || !confirm || !code}
          >
            {fr
              ? "Supprimer définitivement mon compte"
              : "Permanently delete my account"}
          </button>
        </form>
      )}
    </details>
  );
}
