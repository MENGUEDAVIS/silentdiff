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
const MAX_URL_LENGTH = 2048;

/**
 * Checks whether an IPv4 or IPv6 literal belongs to a loopback, private,
 * link-local, CGNAT, multicast, or cloud metadata range.
 */
export function isBlockedIpAddress(ip: string): boolean {
  const cleaned = ip.trim().replace(/^\[|\]$/g, "").toLowerCase();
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

  // IPv6 checks
  if (cleaned === "::" || cleaned === "::1") return true;
  if (cleaned.startsWith("fe80:") || cleaned.startsWith("fc") || cleaned.startsWith("fd")) {
    return true; // link-local & unique local
  }
  if (cleaned.startsWith("::ffff:")) {
    const mapped = cleaned.slice("::ffff:".length);
    if (net.isIP(mapped) === 4) {
      return isBlockedIpAddress(mapped);
    }
    // Node's URL parser normalizes ::ffff:127.0.0.1 to ::ffff:7f00:1 (hex form)
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0] ?? "", 16);
      const lo = Number.parseInt(hexParts[1] ?? "", 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isBlockedIpAddress(ipv4);
      }
    }
    return true;
  }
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
    throw new UnsafeUrlError("URL_INVALID_LENGTH", "URL is empty or exceeds maximum length.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UnsafeUrlError("URL_MALFORMED", "URL is not syntactically valid.");
  }

  const allowedProtocols = options.allowHttp ? new Set(["https:", "http:"]) : new Set(["https:"]);
  if (!allowedProtocols.has(parsed.protocol)) {
    throw new UnsafeUrlError(
      "URL_PROTOCOL_FORBIDDEN",
      `Protocol ${parsed.protocol} is not allowed.`,
    );
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError("URL_USERINFO_FORBIDDEN", "URLs with embedded credentials are forbidden.");
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new UnsafeUrlError("URL_PORT_FORBIDDEN", `Port ${parsed.port} is not allowed.`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".local") ||
    !hostname.includes(".")
  ) {
    if (net.isIP(hostname.replace(/^\[|\]$/g, "")) === 0) {
      throw new UnsafeUrlError("URL_LOCAL_HOST_FORBIDDEN", `Host ${hostname} is not a public domain.`);
    }
  }

  if (isBlockedIpAddress(hostname)) {
    throw new UnsafeUrlError("URL_PRIVATE_IP_FORBIDDEN", `IP address ${hostname} is blocked by SSRF policy.`);
  }

  // Canonicalize without stripping meaningful query parameters or regional paths
  parsed.hash = "";
  parsed.hostname = hostname;
  if ((parsed.protocol === "https:" && parsed.port === "443") || (parsed.protocol === "http:" && parsed.port === "80")) {
    parsed.port = "";
  }
  const canonicalUrl = parsed.toString();
  const configFingerprint = createHash("sha256")
    .update(`v1|page|exact|${canonicalUrl}`, "utf8")
    .digest("hex");

  return { canonicalUrl, hostname, configFingerprint };
}
