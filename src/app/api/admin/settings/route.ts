import { requireAdmin, loadAdminPanel } from "@/application/admin";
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
  belongsToDomain,
  publicDomain,
  UnsafeUrlError,
  validateAndNormalizePublicUrl,
} from "@/domain/url";
import { computeDeterministicDiff } from "@/domain/diff";
import { loadVerifiedFixture } from "@/fixtures/registry";

const AddSourceSchema = z.object({
  action: z.literal("add_source"),
  name: z.string().trim().min(1).max(120),
  domain: z.string().trim().min(3).max(160),
  documentTitle: z.string().trim().min(1).max(160),
  sourceUrl: z.string().trim().url(),
  category: z.enum(["tos", "privacy", "pricing", "api"]),
});

const ToggleSourceSchema = z.object({
  action: z.literal("toggle_source"),
  sourceId: z.string().min(1),
  paused: z.boolean().optional(),
});

const ProbeSchema = z.object({
  locale: z.enum(["fr", "en"]).default("en"),
  action: z.enum([
    "probe_context",
    "probe_bedrock",
    "probe_resend",
    "run_monitor_cycle",
  ]),
});

export async function GET() {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json(await loadAdminPanel(auth.config));
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = UpdateInstanceSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  if (auth.config.demoMode) {
    return NextResponse.json({
      settings: updateAdminSettings(parsed.data),
      analytics: getAdminAnalytics(),
    });
  }
  const repository = getRuntimePostgresRepository();
  let settings;
  try {
    settings = await repository.updateInstanceSettings(parsed.data);
  } catch (error) {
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
    parsed.data.killSwitchActive !== undefined ||
    parsed.data.monthlyCreditCap !== undefined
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
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);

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
      const { logoUrl, invertInDark } = resolveCompanyIcon(domain);
      const sourceData = {
        domain,
        documentTitle,
        category,
        sourceUrl,
        logoUrl,
        invertInDark,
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
        const explainer = new ByokChangeExplainer({
          provider: "bedrock",
          model: auth.config.aiModel,
          awsRegion: auth.config.awsRegion,
          awsBearerTokenBedrock: auth.config.awsBearerTokenBedrock,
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
              : fr
                ? "Bedrock n’a produit aucun résumé vérifiable."
                : "Bedrock returned no verifiable summary.",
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
          ok:
            !summary.skippedByKillSwitch &&
            !summary.errors.length &&
            !summary.delivery.failed,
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
