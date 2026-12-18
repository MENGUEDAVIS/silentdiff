import { createHash } from "node:crypto";
import net from "node:net";

export class UnsafeUrlError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "UnsafeUrlError";
    this.code = code;
  }
}

const ALLOWED_PORTS = new Set(["", "80", "443"]);
export const MAX_URL_LENGTH = 2048;

/**
 * Checks whether an IPv4 or IPv6 literal belongs to a loopback, private,
 * link-local, CGNAT, multicast, or cloud metadata range.
 */
export function isBlockedIpAddress(ip: string): boolean {
  const cleaned = ip
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  const version = net.isIP(cleaned);
  if (version === 0) return false;

  if (version === 4) {
    const parts = cleaned.split(".").map(Number);
    const a = parts[0] ?? -1;
    const b = parts[1] ?? -1;
    if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10/8, loopback
    if (a === 169 && b === 254) return true; // link-local + AWS/GCP/Azure metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  // Limit IPv6 connections to globally routed unicast addresses. This
  // excludes mapped IPv4, translation, local, link-local and multicast ranges.
  const prefix = Number.parseInt(cleaned.split(":")[0] ?? "", 16);
  if (!(prefix >= 0x2000 && prefix <= 0x3fff) || prefix === 0x2002) return true;
  return false;
}

export interface NormalizedPublicUrl {
  readonly canonicalUrl: string;
  readonly hostname: string;
  readonly configFingerprint: string;
}

/**
 * Single canonical URL validator and normalizer for SilentDiff.
 * Rejects non-HTTP(S), userinfo, non-standard ports, localhost, and private/metadata IPs.
 * Preserves meaningful query parameters and regional paths.
 */
export function validateAndNormalizePublicUrl(
  rawUrl: string,
  options: { allowHttp?: boolean } = {},
): NormalizedPublicUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) {
    throw new UnsafeUrlError(
      "URL_INVALID_LENGTH",
      "URL is empty or exceeds maximum length.",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UnsafeUrlError(
      "URL_MALFORMED",
      "URL is not syntactically valid.",
    );
  }

  const allowedProtocols = options.allowHttp
    ? new Set(["https:", "http:"])
    : new Set(["https:"]);
  if (!allowedProtocols.has(parsed.protocol)) {
    throw new UnsafeUrlError(
      "URL_PROTOCOL_FORBIDDEN",
      `Protocol ${parsed.protocol} is not allowed.`,
    );
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError(
      "URL_USERINFO_FORBIDDEN",
      "URLs with embedded credentials are forbidden.",
    );
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new UnsafeUrlError(
      "URL_PORT_FORBIDDEN",
      `Port ${parsed.port} is not allowed.`,
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".local") ||
    !hostname.includes(".")
  ) {
    if (net.isIP(hostname.replace(/^\[|\]$/g, "")) === 0) {
      throw new UnsafeUrlError(
        "URL_LOCAL_HOST_FORBIDDEN",
        `Host ${hostname} is not a public domain.`,
      );
    }
  }

  if (isBlockedIpAddress(hostname)) {
    throw new UnsafeUrlError(
      "URL_PRIVATE_IP_FORBIDDEN",
      `IP address ${hostname} is blocked by SSRF policy.`,
    );
  }

  // Hash routers render a different page that the HTTPS reader cannot fetch.
  if (/^#[!/]/.test(parsed.hash)) {
    throw new UnsafeUrlError(
      "URL_FRAGMENT_ROUTE",
      "A client-side route requires a document URL accessible over HTTPS.",
    );
  }
  // Canonicalize without stripping meaningful query parameters or regional paths
  parsed.hash = "";
  parsed.hostname = hostname;
  if (
    (parsed.protocol === "https:" && parsed.port === "443") ||
    (parsed.protocol === "http:" && parsed.port === "80")
  ) {
    parsed.port = "";
  }
  const canonicalUrl = parsed.toString();
  if (canonicalUrl.length > MAX_URL_LENGTH)
    throw new UnsafeUrlError("URL_INVALID_LENGTH", "Encoded URL is too long.");
  const configFingerprint = createHash("sha256")
    .update(`v1|page|exact|${canonicalUrl}`, "utf8")
    .digest("hex");

  return { canonicalUrl, hostname, configFingerprint };
}

export function publicDomain(input: string): string {
  const url = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  return validateAndNormalizePublicUrl(url, {
    allowHttp: true,
  }).hostname.replace(/^www\./, "");
}

export function belongsToDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}
