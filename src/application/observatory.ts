import { regionalEnabled, regionalMailAvailable } from "./regional-alerts";
import { requestSession } from "./request-session";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import type { Locale } from "@/i18n/messages";
import type { RegionalStore } from "@/db/regional";
export type Observation = Awaited<
  ReturnType<RegionalStore["observations"]>
>[number];
export async function observatoryRows(locale: Locale) {
  const config = loadConfig();
  if (config.demoMode) return { signedIn: false, available: false, rows: [] };
  try {
    const session = await requestSession(config);
    const user = session?.role === "user" ? session.userId : null;
    const rows =
      await getRuntimePostgresRepository().library.alerts.observations(
        user,
        locale,
      );
    const available = regionalMailAvailable(config);
    return {
      signedIn: !!user,
      available,
      rows: regionalEnabled(config)
        ? rows
        : rows.map((row) => ({ ...row, paused: true })),
    };
  } catch {
    console.warn("Regional observations unavailable");
    return { signedIn: false, available: false, rows: [] };
  }
}
