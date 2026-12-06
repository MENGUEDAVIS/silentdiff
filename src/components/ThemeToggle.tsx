"use client";

import { useEffect, useState } from "react";
import type { Locale } from "@/i18n/messages";

export function ThemeToggle({ locale }: { locale: Locale }) {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const saved = window.localStorage.getItem("silentdiff_theme");
    const initial = saved === "dark" ? "dark" : "light";
    setTheme(initial);
    document.documentElement.setAttribute("data-theme", initial);
  }, []);

  function toggle() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    window.localStorage.setItem("silentdiff_theme", next);
  }

  const label =
    theme === "light"
      ? locale === "fr"
        ? "Sombre"
        : "Dark"
      : locale === "fr"
        ? "Clair"
        : "Light";

  return (
    <button
      type="button"
      onClick={toggle}
      className="btn-pill btn-outline"
      aria-label={locale === "fr" ? "Changer le thème" : "Toggle color theme"}
    >
      {label}
    </button>
  );
}
