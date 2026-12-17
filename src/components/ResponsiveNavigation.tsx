"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import type { Locale } from "@/i18n/messages";

export function ResponsiveNavigation({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <div
      className="responsive-navigation"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="mobile-menu-toggle"
        aria-label={locale === "fr" ? "Menu de navigation" : "Navigation menu"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d={open ? "m6 6 12 12M18 6 6 18" : "M4 6h16M4 12h16M4 18h16"}
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <div
        id={panelId}
        className="responsive-navigation-panel"
        data-open={open}
        onClick={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest("a, .app-nav button")
          ) {
            setOpen(false);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
