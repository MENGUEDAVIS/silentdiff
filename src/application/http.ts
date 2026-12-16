import { loadConfig } from "@/config";

/**
 * Builds a canonical public redirect URL using APP_BASE_URL so routes behind
 * reverse proxies (AWS Lightsail, ALB, Caddy, Nginx) never leak internal bind
 * addresses such as http://0.0.0.0:3000.
 */
export function buildPublicRedirectUrl(path: string): URL {
  const base = loadConfig().appBaseUrl;
  return new URL(path, `${base}/`);
}

export function isSameOriginJson(request: Request, appBaseUrl: string) {
  return (
    request.headers.get("origin") === appBaseUrl &&
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ===
      "application/json"
  );
}
