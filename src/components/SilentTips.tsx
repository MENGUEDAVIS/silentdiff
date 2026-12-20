"use client";

import Link from "next/link";
import React, { useState } from "react";
import type { Locale } from "@/i18n/messages";
import { silentTips } from "@/i18n/silent-tips";
import styles from "./SilentTips.module.css";

export function SilentTips({
  locale,
  readingEnabled,
  workspace,
}: {
  locale: Locale;
  readingEnabled: boolean;
  workspace: boolean;
}) {
  const [current, setCurrent] = useState(0);
  const tips = silentTips(locale);
  const fr = locale === "fr";
  const visible = [...tips.slice(current), ...tips.slice(0, current)].slice(
    0,
    2,
  );
  return (
    <section className={styles.tips} aria-label="Silent Tips">
      <header>
        <h2>
          Silent <span>Tips</span>
        </h2>
        <div className={styles.controls}>
          <span aria-hidden="true">
            {current + 1} / {tips.length}
          </span>
          {[-1, 1].map((direction) => (
            <button
              key={direction}
              type="button"
              aria-label={
                direction === 1
                  ? fr
                    ? "Conseil suivant"
                    : "Next tip"
                  : fr
                    ? "Conseil précédent"
                    : "Previous tip"
              }
              onClick={() =>
                setCurrent(
                  (index) => (index + direction + tips.length) % tips.length,
                )
              }
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path
                  d={
                    direction === 1
                      ? "M4 12h16m-7-7 7 7-7 7"
                      : "M20 12H4m7-7-7 7 7 7"
                  }
                />
              </svg>
            </button>
          ))}
        </div>
      </header>
      <div className={styles.pair} aria-live="polite" aria-atomic="true">
        {visible.map((tip) => (
          <article key={tip.id}>
            <h3>{tip.title}</h3>
            <p>{tip.body}</p>
            {readingEnabled ? (
              <Link
                prefetch={false}
                href={
                  workspace
                    ? `/${locale}/app?tab=before-you-agree&tip=${tip.id}`
                    : `/${locale}/before-you-agree`
                }
              >
                {workspace
                  ? tip.action
                  : fr
                    ? "Choisir un service"
                    : "Choose a service"}{" "}
                <span aria-hidden="true">→</span>
              </Link>
            ) : (
              <Link prefetch={false} href={`/${locale}#explore`}>
                {fr ? "Trouver les conditions" : "Find the terms"}{" "}
                <span aria-hidden="true">→</span>
              </Link>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
