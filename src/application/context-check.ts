import { ContextChangeReader } from "@/adapters/changes-context-dev";
import type { AppConfig } from "@/config";
import {
  RepositoryError,
  type PostgresRepository,
  type SharedSourceRecord,
} from "@/db/repository";

export async function readContextSignal(
  repository: PostgresRepository,
  config: AppConfig,
  source: Pick<SharedSourceRecord, "id" | "canonicalUrl">,
  now: Date,
) {
  if (!config.flags.enableContextChanges || !config.contextDevApiKey)
    return null;
  const reader = new ContextChangeReader({
    apiKey: config.contextDevApiKey,
    reserveRequest: async () => {
      const { reservationId } = await repository.reserveContextChangeCredits(
        source.canonicalUrl,
        now,
      );
      return (credits) => repository.settleWebCredits(reservationId, credits);
    },
  });
  try {
    return await reader.check(source);
  } catch (error) {
    if (error instanceof RepositoryError && error.code === "KILL_SWITCH_ACTIVE")
      throw error;
    console.warn(
      "Context change check unavailable. Checking the publisher directly.",
      {
        reason:
          error instanceof RepositoryError
            ? error.code
            : "PROVIDER_UNAVAILABLE",
      },
    );
    return null;
  }
}
