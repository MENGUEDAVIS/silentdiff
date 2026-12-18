"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Locale } from "@/i18n/messages";
import styles from "./InstallApp.module.css";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isInstallPrompt(event: Event): event is InstallPrompt {
  return (
    "prompt" in event &&
    typeof event.prompt === "function" &&
    "userChoice" in event
  );
}

type InstallState =
  "hidden" | "ios" | "menu" | "pending" | "failed" | InstallPrompt;
const InstallContext = createContext<{
  state: InstallState;
  install: () => Promise<void>;
} | null>(null);

// Chromium sends the one-shot event before the profile tab may be mounted.
export function InstallProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<InstallState>("hidden");
  useEffect(() => {
    if (!window.isSecureContext || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .catch(() => {
        console.warn("SilentDiff service worker registration failed.");
      });
    const standalone = window.matchMedia("(display-mode: standalone)");
    const ios =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    function update() {
      setState(
        standalone.matches ||
          ("standalone" in navigator && navigator.standalone === true)
          ? "hidden"
          : ios
            ? "ios"
            : "menu",
      );
    }
    function ready(event: Event) {
      if (!isInstallPrompt(event) || standalone.matches) return;
      event.preventDefault();
      setState(event);
    }
    function installed() {
      setState("hidden");
    }
    update();
    standalone.addEventListener("change", update);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", installed);
    return () => {
      standalone.removeEventListener("change", update);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  async function install() {
    if (typeof state === "string") return;
    setState("pending");
    try {
      await state.prompt();
      const choice = await state.userChoice;
      setState((current) =>
        current === "pending"
          ? choice.outcome === "accepted"
            ? "hidden"
            : "menu"
          : current,
      );
    } catch {
      setState((current) => (current === "pending" ? "failed" : current));
    }
  }
  return (
    <InstallContext.Provider value={{ state, install }}>
      {children}
    </InstallContext.Provider>
  );
}

export function InstallApp({ locale }: { locale: Locale }) {
  const context = useContext(InstallContext);
  if (!context || context.state === "hidden") return null;
  const { state, install } = context;
  const fr = locale === "fr";
  const native = typeof state !== "string" || state === "pending";
  return (
    <section className={styles.install}>
      <h3>
        {fr ? "SilentDiff sur cet appareil" : "SilentDiff on this device"}
      </h3>
      <p>
        {fr
          ? "Ouvrez votre espace depuis une icône, sans chercher l’onglet dans votre navigateur. Une connexion reste nécessaire."
          : "Open your workspace from an icon instead of looking for the browser tab. You’ll still need an internet connection."}
      </p>
      {native ? (
        <button
          type="button"
          className="btn-pill btn-outline"
          disabled={state === "pending"}
          onClick={install}
        >
          {fr ? "Installer SilentDiff" : "Install SilentDiff"}
        </button>
      ) : null}
      <div role="status">
        {state === "ios" && (
          <p>
            {fr
              ? "Dans Safari, touchez Partager, puis Sur l’écran d’accueil. Confirmez avec Ajouter."
              : "In Safari, tap Share, then Add to Home Screen. Tap Add to confirm."}
          </p>
        )}
        {state === "failed" && (
          <p>
            {fr
              ? "L’installation n’a pas pu démarrer."
              : "Installation couldn’t start."}
          </p>
        )}
        {(state === "menu" || state === "failed") && (
          <p>
            {fr
              ? "Si votre navigateur le propose, choisissez « Installer SilentDiff » ou « Ajouter à l’écran d’accueil » dans son menu."
              : "If available in your browser’s menu, choose Install SilentDiff or Add to Home Screen."}
          </p>
        )}
      </div>
    </section>
  );
}
