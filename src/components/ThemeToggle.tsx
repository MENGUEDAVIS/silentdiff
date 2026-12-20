"use client";

import styles from "./ThemeToggle.module.css";
import type { Locale } from "@/i18n/messages";

export function ThemeToggle({ locale }: { locale: Locale }) {
  function toggle() {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try {
      window.localStorage.setItem("silentdiff_theme", next);
    } catch {
      console.warn("Theme preference could not be saved.");
    }
  }
  return (
    <button
      type="button"
      onClick={toggle}
      className={`btn-pill btn-outline theme-toggle ${styles.icon}`}
    >
      <span>
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20.7 14.2A9 9 0 0 1 9.8 3.3a9 9 0 1 0 10.9 10.9Z" />
        </svg>
        <span className={styles.name}>
          {locale === "fr" ? "Activer le thème sombre" : "Switch to dark mode"}
        </span>
      </span>
      <span>
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </svg>
        <span className={styles.name}>
          {locale === "fr" ? "Activer le thème clair" : "Switch to light mode"}
        </span>
      </span>
    </button>
  );
}
