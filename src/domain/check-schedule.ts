import { MS_PER_DAY } from "@/domain/subscription";

export function parseTimestampMs(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Support both ISO-8601 and runtime-state format "YYYY-MM-DD HH:mm UTC"
  const normalized = trimmed.endsWith(" UTC")
    ? `${trimmed.slice(0, -4).replace(" ", "T")}:00Z`
    : trimmed;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

// A retry takes priority over the regular schedule. No timestamp means due now.
export function nextCheckTime(source: {
  readonly lastCheckedAtIso: string | null;
  readonly recheckAt?: string | null;
  readonly checkFrequency: "daily" | "weekly";
}): number | null {
  const retry = parseTimestampMs(source.recheckAt ?? null);
  if (retry !== null) return retry;
  const last = parseTimestampMs(source.lastCheckedAtIso);
  if (last === null) return null;
  return last + (source.checkFrequency === "weekly" ? 7 : 1) * MS_PER_DAY;
}
