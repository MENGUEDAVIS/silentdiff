import { PrivatePageHistory } from "@/components/PrivatePageHistory";
import type { Metadata, Viewport } from "next";
import { InstallProvider } from "@/components/InstallApp";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  appleWebApp: { capable: true, title: "SilentDiff" },
  title: {
    default: "SilentDiff",
    template: "%s | SilentDiff",
  },
};

export const viewport: Viewport = {
  themeColor: "#1d5bff",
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
        <link rel="manifest" href={`/${locale}/manifest.webmanifest`} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <PrivatePageHistory />
        <InstallProvider>{children}</InstallProvider>
      </body>
    </html>
  );
}
