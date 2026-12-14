"use client";

import { useEffect, useState } from "react";
import type { Locale } from "@/i18n/messages";

const WORDS: Record<Locale, readonly string[]> = {
  en: [
    "terms of service",
    "privacy policies",
    "pricing pages",
    "API documentation",
  ],
  fr: [
    "conditions d'utilisation",
    "politiques de confidentialité",
    "pages tarifaires",
    "documentations API",
  ],
};

export function HeroTicker({ locale }: { locale: Locale }) {
  const items = WORDS[locale];
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % items.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, [items.length]);

  return (
    <span className="hero-ticker-wrap" aria-live="polite">
      <span key={items[index]} className="hero-ticker-word">
        {items[index]}
      </span>
    </span>
  );
}
