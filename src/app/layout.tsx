import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "SilentDiff",
    template: "%s | SilentDiff",
  },
};

// Set the theme before the first paint, including pages without a theme button.
const themeScript = `try{if(localStorage.getItem("silentdiff_theme")==="dark") document.documentElement.dataset.theme="dark"}catch{console.warn("Theme preference unavailable.")}`;

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const locale =
    (await headers()).get("x-silentdiff-locale") === "fr" ? "fr" : "en";
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
