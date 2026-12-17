import { BlockList, isIP } from "node:net";

const invalid =
  "Set DATABASE_URL to a valid PostgreSQL connection URL for Lightsail.";
const local =
  "DATABASE_URL points to a local host or a Compose service. Lightsail needs a separate PostgreSQL endpoint.";

// A database can be private inside the VPC. Only reject addresses that
// point back to this single-container deployment or the example setup.
function parseDatabase(input: unknown): string | { url: string } {
  if (typeof input !== "string" || !URL.canParse(input)) return invalid;
  const url = new URL(input);
  if (!["postgres:", "postgresql:"].includes(url.protocol)) return invalid;

  let host: string;
  try {
    // Validate the components pg decodes before it opens a connection.
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
    decodeURI(url.pathname);
    const port = url.searchParams.getAll("port").at(-1) || url.port;
    if (
      port &&
      (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)
    ) {
      return invalid;
    }
    // pg uses the last host parameter if it is non-empty.
    host =
      url.searchParams.getAll("host").at(-1) ||
      decodeURIComponent(url.hostname);
    if (!host || /[/\\@?#\s]/.test(host)) return invalid;
    const address = isIP(host) === 6 ? `[${host}]` : host;
    host = new URL(`http://${address}`).hostname
      .toLowerCase()
      .replace(/^\[|\]$/g, "")
      .replace(/\.$/, "");
  } catch {
    return invalid;
  }

  if (!host || host === "database_endpoint") return invalid;
  if (
    ["localhost", "host.docker.internal", "postgres", "db"].includes(host) ||
    host.endsWith(".localhost")
  )
    return local;

  const family = isIP(host);
  if (family) {
    const loopback = new BlockList();
    loopback.addSubnet("127.0.0.0", 8);
    loopback.addAddress("0.0.0.0");
    loopback.addAddress("::", "ipv6");
    loopback.addAddress("::1", "ipv6");
    if (loopback.check(host, family === 6 ? "ipv6" : "ipv4")) return local;
  }
  if (!host.endsWith(".us-east-1.rds.amazonaws.com")) return { url: input };

  // pg re-encodes the whole URL when it encounters an unescaped space.
  if (/\s|%(?![\da-f]{2})/i.test(input)) return invalid;

  // Scope the AWS roots to PostgreSQL, including the pre-start migration.
  url.searchParams.delete("ssl");
  url.searchParams.set("sslmode", "verify-full");
  url.searchParams.set("sslrootcert", "/app/rds-us-east-1.pem");
  return { url: url.href };
}

export function lightsailDatabaseIssue(input: unknown): string | undefined {
  const result = parseDatabase(input);
  return typeof result === "string" ? result : undefined;
}

export function lightsailDatabaseUrl(input: unknown): string {
  const result = parseDatabase(input);
  if (typeof result === "string") throw new Error(result);
  return result.url;
}
