"use client";

import { useEffect } from "react";

// A history snapshot can outlive a logout in another tab. Re-enter through
// the server before showing account data. Leave local footprint drafts alone.
export function PrivatePageHistory() {
  useEffect(() => {
    const hide = (event: PageTransitionEvent) => {
      if (
        event.persisted &&
        /^\/(fr|en)\/(app|admin|before-you-agree\/lecture)(\/|$)/.test(
          window.location.pathname,
        )
      ) {
        document.body.hidden = true;
      }
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && document.body.hidden) window.location.reload();
    };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  return null;
}
