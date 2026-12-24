import {
  readingContext,
  refreshResearchMap,
  discoveryBlocked,
} from "./reading-context";
import { createHmac } from "node:crypto";
import { resolvePublicDocument } from "@/adapters/public-document";
import { inferCategory } from "@/adapters/discovery-context-dev";
import type { ContextChangeSignal } from "@/adapters/changes-context-dev";
import type { AppConfig } from "@/config";
import type { PostgresRepository } from "@/db/repository";
import { shareablePolicy } from "@/domain/reading-library";
import { publicDomain, validateAndNormalizePublicUrl } from "@/domain/url";
import { type FetchedDocumentSnapshot } from "@/worker/run-monitors";
import { contextSnapshot } from "./context-snapshot";
import { readContextSignal } from "./context-check";
import {
  activateLibraryMonitor,
  type MonitorActivationProvider,
} from "./monitor-activation";
import { monitorProvider } from "./monitor-lifecycle";
import { extractReadingPage } from "./supplied-reading";

// A provider signal is a hint. Only the publisher's verified text may
// advance the library. Never replace a policy with a login page or redirect.
export async function syncLibraryPage(
  repository: PostgresRepository,
  url: string,
  snapshot: FetchedDocumentSnapshot,
  now: Date,
  config: AppConfig,
  signal?: ContextChangeSignal | null,
) {
  if (!shareablePolicy(url)) return;
  const watch = await repository.library.watch(url);
  if (!watch) return;
  if (
    snapshot.finalUrl &&
    validateAndNormalizePublicUrl(snapshot.finalUrl).canonicalUrl !== url
  ) {
    await repository.library.failure(url, now);
    return false;
  }
  const { page } = await extractReadingPage(
    snapshot,
    url,
    url,
    now.toISOString(),
    {
      preferRendered: watch.rendered,
      context:
        watch.rendered && config.contextDevApiKey
          ? readingContext({
              apiKey: config.contextDevApiKey,
              ledger: repository,
              question: "overview",
              now: () => now,
              library: true,
            })
          : undefined,
    },
  );
  if (
    page.quality !== "complete_capture" ||
    (watch.rendered && page.extraction !== "context_dev_scrape")
  ) {
    await repository.library.failure(url, now);
    return false;
  }
  await repository.library.capture(page, signal);
  return true;
}

export async function checkLibrary(
  repository: PostgresRepository,
  config: AppConfig,
  options: {
    now: Date;
    read?: (url: string) => Promise<FetchedDocumentSnapshot>;
    provider?: MonitorActivationProvider;
  },
) {
  const { now } = options;
  const report = { checked: 0, created: 0, deferred: 0, failed: 0 };
  if (
    config.demoMode ||
    !config.flags.enableBeforeYouAgree ||
    (await repository.getInstanceSettings()).killSwitchActive
  )
    return report;
  if (config.contextDevApiKey || options.read) {
    for (const {
      url,
      checked,
      paused,
    } of await repository.library.regional()) {
      if (checked || paused) continue;
      try {
        await repository.withContextMonitorLocks([url], async (locked) => {
          if (
            (await locked.getInstanceSettings()).killSwitchActive ||
            !(await locked.library.claimRegional(now, url))
          )
            return;
          const snapshot = options.read
            ? await options.read(url)
            : await contextSnapshot(
                url,
                config.contextDevApiKey
                  ? readingContext({
                      apiKey: config.contextDevApiKey,
                      ledger: locked,
                      question: "overview",
                      now: () => now,
                      library: true,
                    })
                  : undefined,
              );
          if (snapshot.finalUrl && snapshot.finalUrl !== url) {
            report.failed++;
            return;
          }
          const { page } = await extractReadingPage(
            snapshot,
            url,
            url,
            now.toISOString(),
            {},
          );
          if (await locked.library.seedRegional(page)) report.checked++;
          else report.failed++;
        });
      } catch {
        report.failed++;
      }
    }
  }
  const provider = options.provider ?? monitorProvider(config);
  const candidates = await repository.library.targets(now, !!provider);
  for (const candidate of candidates) {
    try {
      await repository.withContextMonitorLocks(
        [candidate.url],
        async (locked) => {
          if ((await locked.getInstanceSettings()).killSwitchActive) return;
          const [target] = await locked.library.targets(
            now,
            candidate.provision && !!provider,
            candidate.id,
          );
          if (!target || !shareablePolicy(target.url)) return;
          const { url } = target;
          const domain = publicDomain(url);
          if (target.provision && provider) {
            // Back off before a paid request, including if the worker is interrupted.
            await locked.library.deferProvision(target.id, now);
            await resolvePublicDocument(url, AbortSignal.timeout(5000));
            try {
              const result = await activateLibraryMonitor({
                repository: locked,
                provider,
                now,
                appBaseUrl: config.appBaseUrl,
                applicationSecret: config.sessionSecret,
                documents: [
                  {
                    domain,
                    companyName: domain,
                    documentTitle: target.title.slice(0, 160) || domain,
                    sourceUrl: url,
                    category: inferCategory(new URL(url).pathname),
                  },
                ],
              });
              if (result.activated.length) {
                report.created++;
                // The shared scheduler will establish the first baseline this cycle.
                return;
              }
              report.deferred++;
            } catch (error) {
              if ((await locked.getInstanceSettings()).killSwitchActive)
                throw error;
              report.deferred++;
              console.warn(
                "Library monitor activation deferred. Periodic checks remain available.",
              );
            }
          }
          if (!target.due) return;
          const signal = await readContextSignal(
            locked,
            config,
            {
              id: createHmac("sha256", config.sessionSecret)
                .update(target.id)
                .digest("hex"),
              canonicalUrl: url,
            },
            now,
          );
          const snapshot = options.read
            ? await options.read(url)
            : await contextSnapshot(
                url,
                config.contextDevApiKey
                  ? readingContext({
                      apiKey: config.contextDevApiKey,
                      ledger: locked,
                      question: "overview",
                      now: () => now,
                      library: true,
                    })
                  : undefined,
              );
          const ok = await syncLibraryPage(
            locked,
            url,
            snapshot,
            now,
            config,
            signal,
          );
          if (ok) report.checked++;
          else if (ok === false) report.failed++;
        },
        { reserveCapacityLock: candidate.provision },
      );
    } catch {
      report.failed++;
      await repository.library.failure(candidate.url, now);
      console.error(
        "Library check failed. The last verified copy was retained.",
      );
    }
  }
  if (config.contextDevApiKey) {
    for (const { domain, host } of await repository.researchMaps.due(now)) {
      if ((await repository.getInstanceSettings()).killSwitchActive) break;
      try {
        await refreshResearchMap(
          {
            apiKey: config.contextDevApiKey,
            ledger: repository,
            maps: repository.researchMaps,
            question: "overview",
            library: true,
            now: () => now,
          },
          domain,
          host,
        );
      } catch (error) {
        report.failed++;
        console.error("Map refresh failed. Retaining the previous links.");
        if (discoveryBlocked(error)) break;
      }
    }
  }
  return report;
}
