import { verifyPassword } from "@/application/passwords";
import { sessionCookie } from "@/application/request-session";
import { hashSingleUseToken } from "@/application/tokens";
import { readBoundedJson } from "@/application/webhook-body";
import {
  requireAdminMutation,
  requireAdmin,
  loadAdminPanel,
} from "@/application/admin";
import { importPopularSources } from "@/application/popular-catalogue";
import { POPULAR_SOURCES } from "@/data/popular-sources";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ByokChangeExplainer } from "@/adapters/ai-explainer";
import { resolveCompanyIcon } from "@/adapters/brand-context-dev";
import { resolvePublicDocument } from "@/adapters/public-document";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import {
  reconcileMonitor,
  reconcileMonitors,
} from "@/application/reconcile-monitors";
import { runConfiguredCycle } from "@/worker/scheduler";
import { cycleIncomplete } from "@/worker/run-monitors";
import {
  addCatalogueSource,
  getAdminAnalytics,
  listSharedSources,
  toggleSharedSourceStatus,
  updateAdminSettings,
} from "@/application/runtime-state";
import { RepositoryError, UpdateInstanceSettingsSchema } from "@/db/repository";
import { getRuntimePostgresRepository } from "@/db/runtime";
import {
  MAX_URL_LENGTH,
  belongsToDomain,
  publicDomain,
  UnsafeUrlError,
  validateAndNormalizePublicUrl,
} from "@/domain/url";
import { computeDeterministicDiff } from "@/domain/diff";
import { loadVerifiedFixture } from "@/fixtures/registry";

const AddSourceSchema = z.strictObject({
  action: z.literal("add_source"),
  name: z.string().trim().min(1).max(120),
  domain: z.string().trim().min(3).max(160),
  documentTitle: z.string().trim().min(1).max(160),
  sourceUrl: z.string().trim().max(MAX_URL_LENGTH).url(),
  category: z.enum(["tos", "privacy", "pricing", "api"]),
});

const ToggleSourceSchema = z.strictObject({
  action: z.literal("toggle_source"),
  sourceId: z.string().min(1),
  paused: z.boolean().optional(),
});

const ImportSourcesSchema = z.strictObject({
  action: z.literal("import_popular_sources"),
  urls: z
    .array(z.string().max(MAX_URL_LENGTH))
    .min(1)
    .max(POPULAR_SOURCES.length),
});

const ProbeSchema = z.strictObject({
  locale: z.enum(["fr", "en"]).default("en"),
  action: z.enum([
    "probe_context",
    "probe_bedrock",
    "probe_resend",
    "run_monitor_cycle",
  ]),
});

function bedrockFailure(
  status: number | undefined,
  fr: boolean,
  restricted: boolean,
) {
  if (restricted)
    return fr
      ? "AWS refuse l’appel Bedrock (HTTP 400, Operation not allowed). Demandez à AWS Support de vérifier les restrictions du compte."
      : "AWS blocked the Bedrock call (HTTP 400, Operation not allowed). Ask AWS Support to review the account restrictions.";
  if (!status)
    return fr
      ? "Aucune réponse de Bedrock. Vérifiez la région et la connexion."
      : "No response from Bedrock. Check the region and connection.";
  if (status === 401 || status === 403)
    return fr
      ? `Bedrock a refusé l’accès (HTTP ${status}). Vérifiez la clé et le droit bedrock:InvokeModel.`
      : `Bedrock denied access (HTTP ${status}). Check the key and bedrock:InvokeModel permission.`;
  if (status === 400 || status === 404)
    return fr
      ? `Requête Bedrock refusée (HTTP ${status}). Vérifiez le modèle et la région.`
      : `Bedrock rejected the request (HTTP ${status}). Check the model and region.`;
  if (status === 429)
    return fr
      ? "Bedrock est temporairement indisponible ou le quota est atteint (HTTP 429)."
      : "Bedrock is not ready or its quota was reached (HTTP 429).";
  if (status >= 200 && status < 300)
    return fr
      ? "Bedrock a répondu, mais le format ou les citations du résumé n’ont pas pu être validés."
      : "Bedrock responded, but the summary format or quotations could not be verified.";
  return fr
    ? `Erreur Bedrock (HTTP ${status}).`
    : `Bedrock error (HTTP ${status}).`;
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json(await loadAdminPanel(auth.config), {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAdminMutation(request);
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await readBoundedJson(request, 16 * 1024);
  const input = UpdateInstanceSettingsSchema.extend({
    currentPassword: z.string().min(1).optional(),
  }).safeParse(body);
  if (!input.success)
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  const { currentPassword, ...patch } = input.data;
  if (!Object.keys(patch).length) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  if (auth.config.demoMode) {
    return NextResponse.json({
      settings: updateAdminSettings(patch),
      analytics: getAdminAnalytics(),
    });
  }
  const repository = getRuntimePostgresRepository();
  let settings;
  try {
    const token = await sessionCookie(request);
    const account = await repository.findAdminByEmail(auth.profile.email);
    if (
      !token ||
      !account ||
      account.id !== auth.profile.id ||
      !currentPassword ||
      !verifyPassword(currentPassword, account.passwordHash)
    )
      return NextResponse.json(
        { error: "INVALID_CURRENT_PASSWORD" },
        { status: 403 },
      );
    settings = await repository.updateInstanceSettings(patch, {
      id: account.id,
      passwordHash: account.passwordHash,
      tokenHash: hashSingleUseToken(token),
    });
  } catch (error) {
    if (error instanceof RepositoryError && error.code === "NOT_FOUND")
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (
      error instanceof RepositoryError &&
      error.code === "ACTIVE_MONITORS_EXCEED_LIMIT"
    ) {
      return NextResponse.json({ error: error.code }, { status: 409 });
    }
    return NextResponse.json(
      { error: "SETTINGS_UNAVAILABLE" },
      { status: 503 },
    );
  }

  const pending =
    patch.killSwitchActive !== undefined || patch.monthlyCreditCap !== undefined
      ? await reconcileMonitors(repository, auth.config)
      : [];
  return NextResponse.json(
    {
      settings,
      ...(await repository.getAdminOverview()),
      ...(pending.length
        ? { error: "MONITOR_SYNC_PENDING", pendingCount: pending.length }
        : {}),
    },
    { status: pending.length ? 503 : 200 },
  );
}

export async function POST(request: Request) {
  const auth = await requireAdminMutation(request);
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  // The console may submit the full curated catalogue in one import.
  const body: unknown = await readBoundedJson(request, 128 * 1024);

  const library = z
    .object({
      action: z.literal("library"),
      id: z.string().regex(/^[a-f0-9]{64}$/u),
      operation: z.enum(["auto", "daily", "weekly", "paused", "refresh"]),
    })
    .strict()
    .safeParse(body);
  if (library.success) {
    if (auth.config.demoMode)
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const repo = getRuntimePostgresRepository();
    const { id, operation } = library.data;
    const url = await repo.library.url(id);
    if (!url) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    try {
      const changed = await repo.withContextMonitorLocks(
        [url],
        async (locked) => {
          if (
            operation === "refresh" &&
            (await locked.getInstanceSettings()).killSwitchActive
          )
            return false;
          return locked.library.set(url, operation, new Date());
        },
      );
      if (!changed)
        return NextResponse.json(
          { error: "KILL_SWITCH_ACTIVE" },
          { status: 409 },
        );
      if (
        operation !== "refresh" &&
        (await repo.getContextMonitorBinding(url)).monitorId
      )
        await reconcileMonitor(repo, auth.config, url);
      return NextResponse.json({ ok: true });
    } catch {
      return NextResponse.json(
        { error: "MONITOR_SYNC_PENDING" },
        { status: 503 },
      );
    }
  }
  const toggleParsed = ToggleSourceSchema.safeParse(body);
  if (toggleParsed.success) {
    const { sourceId, paused } = toggleParsed.data;
    if (!auth.config.demoMode) {
      const repository = getRuntimePostgresRepository();
      const source = z.string().uuid().safeParse(sourceId).success
        ? await repository.getSharedSource(sourceId)
        : null;
      if (!source)
        return NextResponse.json(
          { error: "SOURCE_NOT_FOUND" },
          { status: 404 },
        );
      try {
        await reconcileMonitor(repository, auth.config, source.canonicalUrl, {
          pauseByAdmin: paused ?? source.status === "active",
        });
        return NextResponse.json(await repository.getAdminOverview());
      } catch {
        return NextResponse.json(
          {
            error: "MONITOR_SYNC_PENDING",
            ...(await repository.getAdminOverview()),
          },
          { status: 503 },
        );
      }
    }
    const updated = toggleSharedSourceStatus(sourceId, paused);
    if (!updated) {
      return NextResponse.json({ error: "SOURCE_NOT_FOUND" }, { status: 404 });
    }
    return NextResponse.json({
      source: updated,
      sharedSources: listSharedSources(),
      analytics: getAdminAnalytics(),
    });
  }

  const batch = ImportSourcesSchema.safeParse(body);
  if (batch.success) {
    try {
      const inserted = await importPopularSources(
        auth.config.demoMode ? null : getRuntimePostgresRepository(),
        batch.data.urls,
      );
      return inserted === null
        ? NextResponse.json({ error: "INVALID_SOURCE" }, { status: 400 })
        : NextResponse.json({ inserted });
    } catch {
      return NextResponse.json(
        { error: "SOURCE_UNAVAILABLE" },
        { status: 503 },
      );
    }
  }

  const addParsed = AddSourceSchema.safeParse(body);
  if (addParsed.success) {
    const duplicate = () =>
      NextResponse.json({ error: "SOURCE_ALREADY_EXISTS" }, { status: 409 });
    try {
      const { name, sourceUrl, documentTitle, category } = addParsed.data;
      const domain = publicDomain(addParsed.data.domain);
      if (
        !belongsToDomain(
          validateAndNormalizePublicUrl(sourceUrl).hostname,
          domain,
        )
      )
        return NextResponse.json({ error: "INVALID_SOURCE" }, { status: 400 });
      const sourceData = {
        domain,
        documentTitle,
        category,
        sourceUrl,
        ...resolveCompanyIcon(sourceUrl),
      };
      if (!auth.config.demoMode) {
        const repository = getRuntimePostgresRepository();
        await resolvePublicDocument(sourceUrl);
        const added = await repository.withContextMonitorLocks(
          [sourceUrl],
          (locked) =>
            locked.addAdminSource({ companyName: name, ...sourceData }),
          { reserveCapacityLock: false },
        );
        if (!added) return duplicate();
        return NextResponse.json(await repository.getAdminOverview(), {
          status: 201,
        });
      }
      const source = addCatalogueSource({ name, ...sourceData });
      if (!source) return duplicate();
      return NextResponse.json(
        {
          source,
          sharedSources: listSharedSources(),
          analytics: getAdminAnalytics(),
        },
        { status: 201 },
      );
    } catch (error) {
      if (
        error instanceof UnsafeUrlError ||
        (error instanceof RepositoryError && error.code === "INVALID_INPUT")
      )
        return NextResponse.json({ error: "INVALID_SOURCE" }, { status: 400 });
      return NextResponse.json(
        { error: "SOURCE_UNAVAILABLE" },
        { status: 503 },
      );
    }
  }

  const probeParsed = ProbeSchema.safeParse(body);
  if (probeParsed.success) {
    const fr = probeParsed.data.locale === "fr";
    if (auth.config.demoMode)
      return NextResponse.json(
        { ok: false, error: "MONITORING_DISABLED_IN_DEMO" },
        { status: 409 },
      );
    if (
      probeParsed.data.action !== "run_monitor_cycle" &&
      (await getRuntimePostgresRepository().getInstanceSettings())
        .killSwitchActive
    ) {
      return NextResponse.json(
        { ok: false, error: "KILL_SWITCH_ACTIVE" },
        { status: 423 },
      );
    }
    try {
      if (probeParsed.data.action === "probe_context") {
        if (!auth.config.contextDevApiKey) {
          return NextResponse.json({
            ok: false,
            message: fr
              ? "La clé Context.dev est absente."
              : "Context.dev key is missing.",
          });
        }
        const provider = new ContextDevMonitorProvider({
          apiKey: auth.config.contextDevApiKey,
        });
        const limits = await provider.getActiveMonitorCount();
        return NextResponse.json({
          ok: true,
          message: fr
            ? `Context.dev · ${limits.used} suivis sur ${limits.limit}.`
            : `Context.dev · ${limits.used} of ${limits.limit} monitors used.`,
        });
      }

      if (probeParsed.data.action === "probe_bedrock") {
        if (
          !auth.config.flags.enableAiExplainer ||
          auth.config.aiProvider !== "bedrock" ||
          !auth.config.awsBearerTokenBedrock
        ) {
          return NextResponse.json({
            ok: false,
            message: fr
              ? "Activez et configurez Bedrock avant de le tester."
              : "Enable and configure Bedrock before testing.",
          });
        }
        const v1 = loadVerifiedFixture("northstar-pricing-v1");
        const v2 = loadVerifiedFixture("northstar-pricing-v2");
        const diff = computeDeterministicDiff(v1.content, v2.content);
        // The production explainer deliberately falls back on any failure.
        // Only expose a known error category and status, never AWS error bodies.
        let status: number | undefined;
        let restricted = false;
        const explainer = new ByokChangeExplainer({
          provider: "bedrock",
          onUsage: (usage) =>
            getRuntimePostgresRepository().recordAiUsage({
              ...usage,
              scope: "admin",
            }),
          model: auth.config.aiModel,
          awsRegion: auth.config.awsRegion,
          awsBearerTokenBedrock: auth.config.awsBearerTokenBedrock,
          fetchImpl: async (url, init) => {
            const response = await fetch(url, init);
            status = response.status;
            if (status === 400) {
              const error: unknown = await response.json().catch(() => null);
              restricted = z
                .object({ message: z.literal("Operation not allowed") })
                .safeParse(error).success;
            }
            return response;
          },
        });
        const res = await explainer.explain({
          oldText: v1.content,
          newText: v2.content,
          diff,
          language: probeParsed.data.locale,
          documentTitle: "Pricing",
          sourceUrl: v2.sourceUrl,
        });
        return NextResponse.json({
          ok: res.analysisStatus === "completed",
          message:
            res.analysisStatus === "completed"
              ? `Bedrock (${res.model}) · ${res.summary}`
              : bedrockFailure(status, fr, restricted),
        });
      }

      if (probeParsed.data.action === "probe_resend") {
        if (
          auth.config.emailProvider !== "resend" ||
          !auth.config.resendApiKey
        ) {
          return NextResponse.json({
            ok: false,
            message: fr
              ? "Activez et configurez Resend avant de le tester."
              : "Enable and configure Resend before testing.",
          });
        }
        const fromDomain =
          auth.config.emailFrom.split("@")[1]?.toLowerCase() ?? "";
        const domainsRes = await fetch("https://api.resend.com/domains", {
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: { Authorization: `Bearer ${auth.config.resendApiKey}` },
        });
        if (!domainsRes.ok) {
          return NextResponse.json({
            ok: false,
            message: fr
              ? `Échec de la vérification Resend (HTTP ${domainsRes.status}).`
              : `Resend check failed (HTTP ${domainsRes.status}).`,
          });
        }
        const domainsJson = z
          .object({
            data: z.array(z.object({ name: z.string(), status: z.string() })),
          })
          .parse(await domainsRes.json());
        const verifiedDomains = domainsJson.data
          .filter((d) => d.status === "verified")
          .map((d) => d.name.toLowerCase());
        const domainOk = verifiedDomains.includes(fromDomain);
        return NextResponse.json({
          ok: domainOk,
          message: domainOk
            ? fr
              ? "Resend a vérifié le domaine d’envoi."
              : "Resend has verified the sending domain."
            : fr
              ? "Le domaine d’envoi est absent des domaines vérifiés par Resend."
              : "The sending domain is missing from the verified Resend domains.",
        });
      }

      if (probeParsed.data.action === "run_monitor_cycle") {
        const summary = await runConfiguredCycle(auth.config);
        return NextResponse.json({
          ok: !summary.skippedByKillSwitch && !cycleIncomplete(summary),
          summary,
        });
      }
    } catch {
      return NextResponse.json(
        { ok: false, error: "PROVIDER_UNAVAILABLE" },
        { status: 503 },
      );
    }
  }

  return NextResponse.json({ error: "UNKNOWN_ACTION" }, { status: 400 });
}
