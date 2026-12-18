"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const visitKey = "silentdiff.readingVisit";
const visitWindow = 30 * 60 * 1000;

export function ReadingVisit() {
  const pathname = usePathname();
  useEffect(trackVisibleReading, [pathname]);
  return null;
}

export function trackVisibleReading() {
  function visible() {
    if (document.visibilityState !== "visible") return;
    const now = Date.now();
    // A POST redirect remounts the layout. Remember only the time in this tab.
    try {
      const previous = Number(window.sessionStorage.getItem(visitKey));
      window.sessionStorage.setItem(visitKey, String(now));
      if (previous > 0 && previous <= now && now - previous < visitWindow)
        return;
    } catch {
      // Skip analytics if the browser disallows storage.
      return;
    }
    void fetch("/api/before-you-agree/visit", {
      method: "POST",
      headers: { "x-reading-visit": "visible" },
      credentials: "omit",
      referrerPolicy: "strict-origin",
      keepalive: true,
    })
      .then((response) => {
        if (!response.ok) console.warn("Could not count reading visit.");
      })
      .catch(() => console.warn("Could not send reading visit."));
  }
  visible();
  document.addEventListener("visibilitychange", visible);
  return () => document.removeEventListener("visibilitychange", visible);
}
