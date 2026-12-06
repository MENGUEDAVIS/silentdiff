import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";

export interface ResolvedBrandIcon {
  readonly logoUrl: string;
  readonly invertInDark: boolean;
  readonly source: "local_curated" | "context_dev_brand" | "fallback";
}

function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0] ?? "";
}

/**
 * Resolves a company's square icon mark:
 * 1. Reuses local verified icon marks for curated companies (0 API credits).
 * 2. Queries Context.dev Brand API when CONTEXT_DEV_API_KEY is configured,
 *    preferring square icon marks over wide wordmarks.
 * 3. Falls back safely to /logo.png when offline or unavailable.
 */
export async function resolveCompanyIcon(
  rawDomainOrUrl: string,
  contextDevApiKey: string | undefined,
): Promise<ResolvedBrandIcon> {
  const domain = normalizeDomain(rawDomainOrUrl);
  if (!domain) {
    return { logoUrl: "/logo.png", invertInDark: false, source: "fallback" };
  }

  const curated = PUBLIC_CATALOGUE_COMPANIES.find((c) => c.domain === domain);
  if (curated) {
    return {
      logoUrl: curated.logoUrl,
      invertInDark: curated.invertInDark,
      source: "local_curated",
    };
  }

  if (!contextDevApiKey) {
    return { logoUrl: "/logo.png", invertInDark: false, source: "fallback" };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://www.context.dev/api/v1/brands/retrieve?domain=${encodeURIComponent(domain)}`,
      {
        headers: {
          Authorization: `Bearer ${contextDevApiKey}`,
          Accept: "application/json",
        },
        signal: controller.signal,
      },
    );
    clearTimeout(timer);

    if (!res.ok) {
      return { logoUrl: "/logo.png", invertInDark: false, source: "fallback" };
    }

    const payload: unknown = await res.json();
    const iconUrl = extractPreferredIconUrl(payload);
    if (iconUrl && iconUrl.startsWith("https://")) {
      return {
        logoUrl: iconUrl,
        invertInDark: false,
        source: "context_dev_brand",
      };
    }
  } catch {
    // Graceful fallback: never block source creation if Brand API times out
  }

  return { logoUrl: "/logo.png", invertInDark: false, source: "fallback" };
}

function extractPreferredIconUrl(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const data = (root.data && typeof root.data === "object"
    ? root.data
    : root) as Record<string, unknown>;

  // Prefer square icon assets over wide wordmarks
  const logos = data.logos;
  if (Array.isArray(logos)) {
    const iconMatch = logos.find(
      (item) =>
        item &&
        typeof item === "object" &&
        (item as Record<string, unknown>).type === "icon" &&
        typeof (item as Record<string, unknown>).url === "string",
    ) as Record<string, unknown> | undefined;
    if (iconMatch && typeof iconMatch.url === "string") {
      return iconMatch.url;
    }
  }

  if (typeof data.icon === "string") return data.icon;
  if (typeof data.iconUrl === "string") return data.iconUrl;
  if (typeof data.logo === "string") return data.logo;
  return null;
}
