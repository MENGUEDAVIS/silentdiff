import { isIP } from "node:net";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Reader } from "mmdb-lib";
import { isBlockedIpAddress } from "@/domain/url";
import { countries } from "@/domain/reading-scope";
import { forwardedAddress } from "./network-hash";
import { z } from "zod";

const countryRecord = z.object({ country_code: z.string().length(2) });
function openDatabase() {
  try {
    return new Reader(
      readFileSync(
        join(
          process.cwd(),
          "node_modules",
          "@ip-location-db",
          "geo-whois-asn-country-mmdb",
          "geo-whois-asn-country.mmdb",
        ),
      ),
    );
  } catch {
    console.warn(
      "Country database unavailable. Only declared countries will be used.",
    );
    return null;
  }
}
// Cache the immutable local database only. Never cache addresses or guesses.
let db: ReturnType<typeof openDatabase> | undefined;
function lookup(ip: string): unknown {
  if (db === undefined) db = openDatabase();
  return db?.get(ip);
}

// Only enable at an origin behind a proxy that appends or replaces the last hop.
// This is a display hint. It cannot establish legal residence or grant access.
export function countryHint(
  headers: Pick<Headers, "get">,
  enabled: boolean,
  declared: string | undefined,
  resolve: (ip: string) => unknown = lookup,
) {
  if (!enabled || declared) return;
  const ip = forwardedAddress(headers);
  if (!ip || !isIP(ip) || isBlockedIpAddress(ip)) return;
  try {
    const result = countryRecord.safeParse(resolve(ip));
    if (result.success && countries.includes(result.data.country_code))
      return result.data.country_code;
  } catch {
    console.warn("Country lookup failed. Leaving country unspecified.");
  }
}
