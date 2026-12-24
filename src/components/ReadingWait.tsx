"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Locale } from "@/i18n/messages";
import styles from "./ReadingWait.module.css";

const tips = {
  fr: [
    [
      "Un compte fermé, des données effacées ?",
      "Cherchez aussi « conservation ». Certaines informations peuvent rester archivées après la fermeture du compte.",
    ],
    [
      "Un paiement débité deux fois ?",
      "Gardez les références des deux opérations. Ne partagez jamais votre code secret ni le code reçu par SMS.",
    ],
    [
      "Une offre gratuite aujourd’hui",
      "Avant de commencer un essai, vérifiez le prix après l’essai et la date limite pour annuler.",
    ],
    [
      "Qui peut lire vos données ?",
      "Repérez les rubriques « destinataires » et « partage ». Elles indiquent qui peut recevoir vos informations et pourquoi.",
    ],
    [
      "Vos contenus servent-ils à l’IA ?",
      "« Améliorer nos services » ne suffit pas pour conclure. Cherchez une mention explicite de l’entraînement des modèles.",
    ],
  ],
  en: [
    [
      "Closed account, erased data?",
      "Look for “retention” too. Some records may be kept after the account closes.",
    ],
    [
      "Charged twice?",
      "Keep both transaction references. Never share your PIN or a code sent by text.",
    ],
    [
      "Free today, what about tomorrow?",
      "Before you start a trial, check what it costs afterwards and when you need to cancel.",
    ],
    [
      "Who gets your information?",
      "Look for “recipients” and “sharing”. These sections tell you who may receive your information and why.",
    ],
    [
      "Can your content train AI?",
      "“Improve our services” alone does not answer that. Look for an explicit reference to model training.",
    ],
  ],
} as const;

export function ReadingWait({ locale }: { locale: Locale }) {
  const fr = locale === "fr";
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const rows = tips[locale];
  const tip = rows[index] ?? rows[0];
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = panel.current;
    dialog?.showModal();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      setPaused(true);
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    if (paused) return;
    const handle = window.setInterval(
      () => setIndex((i) => (i + 1) % rows.length),
      10000,
    );
    return () => window.clearInterval(handle);
  }, [paused, rows.length]);
  return (
    <>
      <dialog
        ref={panel}
        className={styles.panel}
        aria-label={fr ? "Lecture en cours" : "Reading in progress"}
      >
        <div className={styles.header}>
          <b>SilentDiff</b>
          <button type="button" onClick={() => panel.current?.close()}>
            {fr ? "Réduire" : "Minimise"}
          </button>
        </div>
        <p role="status">
          {fr
            ? "Nous vérifions les textes pour répondre à votre question."
            : "We’re checking the documents for your answer."}
        </p>
        <progress
          aria-label={fr ? "Lecture en cours" : "Reading in progress"}
        />
        <div className={styles.card}>
          <small>
            Silent Tips · {index + 1}/{rows.length}
          </small>
          <h3>{tip[0]}</h3>
          <p>{tip[1]}</p>
          <div className={styles.header}>
            <button type="button" onClick={() => setPaused(!paused)}>
              {paused ? (fr ? "Reprendre" : "Resume") : "Pause"}
            </button>
            <button
              type="button"
              onClick={() => {
                setPaused(true);
                setIndex((i) => (i + 1) % rows.length);
              }}
            >
              {fr ? "Conseil suivant" : "Next tip"} →
            </button>
          </div>
        </div>
      </dialog>
      <button
        type="button"
        className="btn-pill btn-outline"
        onClick={() => panel.current?.showModal()}
      >
        {fr ? "Voir les conseils" : "View tips"}
      </button>
    </>
  );
}

export function ReadingContinuation({
  locale,
  children,
  follow = false,
}: {
  locale: Locale;
  children: ReactNode;
  follow?: boolean;
}) {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const reset = () => setPending(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  return (
    <form
      className={follow ? "bya-form bya-followup" : "bya-form"}
      method="post"
      action="/api/app/before-you-agree/inspect"
      onSubmit={(event) => {
        if (pending) event.preventDefault();
        else setPending(true);
      }}
    >
      {children}
      {pending && <ReadingWait locale={locale} />}
    </form>
  );
}
