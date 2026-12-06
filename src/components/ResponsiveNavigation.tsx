"use client";

import { useRef, type ReactNode } from "react";
import type { Locale } from "@/i18n/messages";

export function ResponsiveNavigation({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);

  return (
    <details
      className="responsive-navigation"
      ref={disclosure}
      onKeyDown={(event) => {
        if (event.key === "Escape" && disclosure.current?.open) {
          disclosure.current.open = false;
          summary.current?.focus();
        }
      }}
    >
      <summary
        ref={summary}
        aria-label={locale === "fr" ? "Menu de navigation" : "Navigation menu"}
      >
        <svg className="menu-open-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <svg className="menu-close-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </summary>
      <div
        className="responsive-navigation-panel"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a") && disclosure.current) {
            disclosure.current.open = false;
          }
        }}
      >
        {children}
      </div>
    </details>
  );
}
