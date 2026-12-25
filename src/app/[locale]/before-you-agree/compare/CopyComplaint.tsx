"use client";

import { useState } from "react";
import type { Locale } from "@/i18n/messages";

export function CopyComplaint({
  locale,
  message,
}: {
  locale: Locale;
  message: string;
}) {
  const [copied, setCopied] = useState<boolean>();
  const fr = locale === "fr";
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <>
      <button className="btn-pill btn-ink" type="button" onClick={copy}>
        {fr ? "Copier le modèle" : "Copy template"}
      </button>
      <p role="status">
        {copied === undefined
          ? null
          : copied
            ? fr
              ? "Modèle copié. Complétez-le dans votre messagerie."
              : "Copied. Fill in the details in your messaging app."
            : fr
              ? "Copie automatique indisponible. Sélectionnez le texte ci-dessus et choisissez Copier."
              : "Clipboard unavailable. Select the text above and choose Copy."}
      </p>
    </>
  );
}
