import type { MetadataRoute } from "next";
import { isLocale } from "@/i18n/messages";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale } = await params;
  if (!isLocale(locale)) return new Response(null, { status: 404 });
  const manifest: MetadataRoute.Manifest = {
    id: "/",
    name: "SilentDiff",
    short_name: "SilentDiff",
    lang: locale,
    description:
      locale === "fr"
        ? "Lisez les conditions d’un service et retrouvez les changements des pages que vous suivez."
        : "Read a service’s terms and check what changed on the pages you follow.",
    start_url: `/${locale}/app`,
    scope: "/",
    display: "standalone",
    theme_color: "#1d5bff",
    background_color: "#ffffff",
    icons: [192, 512].map((size) => ({
      src: `/silentdiff-${size}.png`,
      sizes: `${size}x${size}`,
      type: "image/png",
      purpose: "any",
    })),
  };
  return Response.json(manifest, {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
