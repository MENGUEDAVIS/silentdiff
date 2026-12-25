"use client";
import { useEffect, useRef, useState } from "react";
import type { Service } from "@/domain/footprint";
import type { Locale } from "@/i18n/messages";
import styles from "./Footprint.module.css";

type Snapshot = {
  binding: string;
  saved: { revision: string; products: string[]; savedAt: string } | null;
};
function snapshot(value: unknown): Snapshot {
  if (
    !value ||
    typeof value !== "object" ||
    !("binding" in value) ||
    typeof value.binding !== "string" ||
    !("saved" in value)
  )
    throw Error("Invalid response");
  const { binding, saved } = value;
  if (saved === null) return { binding, saved };
  if (
    !saved ||
    typeof saved !== "object" ||
    !("revision" in saved) ||
    typeof saved.revision !== "string" ||
    !("savedAt" in saved) ||
    typeof saved.savedAt !== "string" ||
    !("products" in saved) ||
    !Array.isArray(saved.products) ||
    !saved.products.every((p) => typeof p === "string")
  )
    throw Error("Invalid selection");
  return {
    binding,
    saved: {
      revision: saved.revision,
      savedAt: saved.savedAt,
      products: saved.products,
    },
  };
}

export function FootprintSave({
  locale,
  services,
  chosen,
  restore,
}: {
  locale: Locale;
  services: Service[];
  chosen: Service[];
  restore: (services: Service[]) => void;
}) {
  const fr = locale === "fr";
  const [current, setCurrent] = useState<Snapshot>();
  const [status, setStatus] = useState("");
  const [login, setLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const catalogueIds = new Set(services.map((s) => s.id));
  const eligible = chosen.filter((s) => catalogueIds.has(s.id));
  function reset() {
    generation.current++;
    setCurrent(undefined);
    setStatus("");
    setLogin(false);
    setBusy(false);
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) reset();
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  const saved = current?.saved;
  const known = services.filter((s) => saved?.products.includes(s.id));
  const hasNew = known.some((s) => !chosen.some((c) => s.id === c.id));
  const unchanged =
    saved &&
    !hasNew &&
    known.length === saved.products.length &&
    known.length === eligible.length;
  async function request(method: "POST" | "PUT" | "DELETE") {
    if (busy) return;
    if (
      method === "DELETE" &&
      !window.confirm(
        fr
          ? "Supprimer la sélection de votre compte ? Le bilan ouvert restera sur cet appareil."
          : "Delete the saved selection from your account? The open checkup will stay on this device.",
      )
    )
      return;
    const attempt = ++generation.current;
    setBusy(true);
    setStatus("");
    setLogin(false);
    try {
      const response = await fetch("/api/app/footprint", {
        method,
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
        headers: {
          ...(current && method !== "POST"
            ? { "x-footprint-session": current.binding }
            : {}),
          ...(method === "DELETE" && saved
            ? { "If-Match": saved.revision }
            : {}),
          ...(method === "PUT" ? { "Content-Type": "application/json" } : {}),
        },
        body:
          method === "PUT"
            ? JSON.stringify({
                revision: saved?.revision ?? null,
                confirmed: true,
                products: eligible.map((s) => s.id),
              })
            : undefined,
      });
      if (attempt !== generation.current) return;
      if (response.status === 401) {
        setCurrent(undefined);
        setLogin(true);
        return;
      }
      if (response.status === 409) {
        setCurrent(undefined);
        setStatus(
          fr
            ? "Le compte ou la sélection a changé. Vérifiez la sauvegarde avant de continuer."
            : "The account or selection changed. Check the saved copy before continuing.",
        );
        return;
      }
      if (!response.ok) throw Error("Unavailable");
      if (method === "DELETE") {
        setCurrent(undefined);
        setStatus(fr ? "Sauvegarde supprimée." : "Saved copy deleted.");
        return;
      }
      const data = snapshot(await response.json());
      if (attempt !== generation.current) return;
      setCurrent(data);
      if (method === "PUT")
        setStatus(fr ? "Sélection enregistrée." : "Selection saved.");
    } catch {
      if (attempt !== generation.current) return;
      setCurrent(undefined);
      setStatus(
        fr
          ? "Impossible de confirmer la sauvegarde. Vérifiez votre connexion puis consultez la copie du compte."
          : "Could not confirm the saved copy. Check your connection and reload the account copy.",
      );
    } finally {
      if (attempt === generation.current) setBusy(false);
    }
  }
  return (
    <details
      className={styles.result}
      onToggle={(e) => {
        if (!e.currentTarget.open) reset();
      }}
    >
      <summary>
        {chosen.length
          ? fr
            ? "Enregistrer ma sélection"
            : "Save my selection"
          : fr
            ? "Retrouver ma sélection"
            : "Restore my selection"}
      </summary>
      <p>
        {fr
          ? "Seuls les services reconnus que vous confirmez seront conservés sur votre compte jusqu’à suppression. Les textes collés et les inconnus restent ici. Aucun suivi ni e-mail."
          : "Only recognised services you confirm will be kept on your account until deleted. Pasted text and unknown services stay here. No monitoring or email."}
      </p>
      {!current && (
        <button
          type="button"
          className="btn-pill btn-outline"
          disabled={busy}
          onClick={() => request("POST")}
        >
          {fr ? "Consulter ma sauvegarde" : "Check saved selection"}
        </button>
      )}
      {login && (
        <p>
          {fr
            ? "Connectez-vous dans un autre onglet puis revenez ici et consultez à nouveau votre sauvegarde."
            : "Sign in in another tab, then come back here and check your saved selection again."}{" "}
          <a
            href={`/${locale}/login`}
            target="_blank"
            rel="noreferrer noopener"
          >
            {fr ? "Se connecter ou créer un compte" : "Sign in or register"} ↗
          </a>
        </p>
      )}
      {current && (
        <>
          {saved ? (
            <>
              <p>
                {fr ? "Enregistré le" : "Saved on"}{" "}
                {new Date(saved.savedAt).toLocaleDateString(locale)} ·{" "}
                {known.map((s) => s.name).join(", ")}
              </p>
              {known.length !== saved.products.length && (
                <p>
                  {fr
                    ? "Certains services ne sont plus dans le catalogue."
                    : "Some services are no longer in the catalogue."}
                </p>
              )}
              <div className={styles.actions}>
                {hasNew && (
                  <button
                    type="button"
                    disabled={busy}
                    className="btn-pill btn-outline"
                    onClick={() => restore(known)}
                  >
                    {fr ? "Ajouter à mon bilan" : "Add to my checkup"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  className={styles.link}
                  onClick={() => request("DELETE")}
                >
                  {fr ? "Supprimer la sauvegarde" : "Delete saved selection"}
                </button>
              </div>
            </>
          ) : (
            <p>
              {fr ? "Aucune sélection enregistrée." : "No saved selection."}
            </p>
          )}
          {chosen.length > 0 && !unchanged && (
            <>
              <p>
                {fr ? "À enregistrer" : "To save"} · {eligible.length} /{" "}
                {chosen.length} · {eligible.map((s) => s.name).join(", ")}
              </p>
              <button
                type="button"
                className="btn-pill btn-accent"
                disabled={busy || !eligible.length}
                onClick={() => request("PUT")}
              >
                {saved
                  ? fr
                    ? "Remplacer ma sauvegarde"
                    : "Replace saved selection"
                  : fr
                    ? "Confirmer l’enregistrement"
                    : "Confirm save"}
              </button>
            </>
          )}
        </>
      )}
      <p role="status">
        {busy ? (fr ? "Vérification…" : "Checking…") : status}
      </p>
    </details>
  );
}
