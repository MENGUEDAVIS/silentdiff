import { getAdminSettings } from "@/application/runtime-state";
import type { PostgresRepository } from "@/db/repository";

// Only the global emergency stop blocks new requests. Watch status belongs
// to the scheduler and has no effect on a one-off reading.
export async function unavailableReadingUrls(
  repository: PostgresRepository | null,
  urls: readonly string[],
): Promise<Set<string>> {
  const settings = repository
    ? await repository.getInstanceSettings()
    : getAdminSettings();
  return new Set(settings.killSwitchActive ? urls : []);
}
