"use client";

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
      className="btn-pill btn-outline theme-toggle"
    >
      <span>{locale === "fr" ? "Sombre" : "Dark"}</span>
      <span>{locale === "fr" ? "Clair" : "Light"}</span>
    </button>
  );
}
