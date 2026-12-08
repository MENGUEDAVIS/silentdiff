import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ByokChangeExplainer } from "@/adapters/ai-explainer";
import { resolveCompanyIcon } from "@/adapters/brand-context-dev";
import { IdempotentEmailDispatcher } from "@/adapters/email";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import {
  InMemoryBaselineStore,
  createEmailProviderFromConfig,
  createExplainerFromConfig,
} from "@/application/change-pipeline";
import {
  addCatalogueSource,
  getAdminAnalytics,
  getAdminSettings,
  listSharedSources,
  toggleSharedSourceStatus,
  updateAdminSettings,
} from "@/application/runtime-state";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { computeDeterministicDiff } from "@/domain/diff";
import { loadVerifiedFixture } from "@/fixtures/registry";
import { runScheduledMonitorCycle } from "@/worker/run-monitors";

async function requireAdmin() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
  if (!session || session.role !== "instance_admin") return null;
  return { session, config };
}

const UpdateSettingsSchema = z.object({
  monthlyCreditCap: z.number().int().min(0).optional(),
  maxActiveMonitors: z.number().int().min(1).optional(),
  defaultWindowDays: z.number().int().min(7).max(90).optional(),
  allowPublicSignups: z.boolean().optional(),
  killSwitchActive: z.boolean().optional(),
});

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
});

const ProbeSchema = z.object({
  action: z.enum(["probe_context", "probe_bedrock", "probe_resend", "run_monitor_cycle"]),
});

export async function GET() {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const settings = auth.config.demoMode
    ? getAdminSettings()
    : updateAdminSettings({
        allowPublicSignups: (
          await getRuntimePostgresRepository().getInstanceSettings()
        ).allowPublicSignups,
      });
  return NextResponse.json({
    settings,
    sharedSources: listSharedSources(),
    analytics: getAdminAnalytics(),
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = UpdateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  let persistedAllowPublicSignups: boolean | undefined;
  if (!auth.config.demoMode) {
    const repository = getRuntimePostgresRepository();
    persistedAllowPublicSignups =
      parsed.data.allowPublicSignups === undefined
        ? (await repository.getInstanceSettings()).allowPublicSignups
        : (
            await repository.updateInstanceSettings({
              allowPublicSignups: parsed.data.allowPublicSignups,
            })
          ).allowPublicSignups;
  }
  const updatedSettings = updateAdminSettings({
    ...parsed.data,
    ...(persistedAllowPublicSignups === undefined
      ? {}
      : { allowPublicSignups: persistedAllowPublicSignups }),
  });
  return NextResponse.json({
    settings: updatedSettings,
    analytics: getAdminAnalytics(),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);

  const toggleParsed = ToggleSourceSchema.safeParse(body);
  if (toggleParsed.success) {
    const updated = toggleSharedSourceStatus(toggleParsed.data.sourceId);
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
    try {
      const icon = await resolveCompanyIcon(
        addParsed.data.domain || addParsed.data.sourceUrl,
        auth.config.contextDevApiKey,
      );
      const source = addCatalogueSource({
        ...addParsed.data,
        logoUrl: icon.logoUrl,
        invertInDark: icon.invertInDark,
      });
      return NextResponse.json(
        {
          source,
          sharedSources: listSharedSources(),
          analytics: getAdminAnalytics(),
        },
        { status: 201 },
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "INVALID_SOURCE" },
        { status: 400 },
      );
    }
  }

  const probeParsed = ProbeSchema.safeParse(body);
  if (probeParsed.success) {
    if (probeParsed.data.action === "probe_context") {
      if (!auth.config.contextDevApiKey) {
        return NextResponse.json({ ok: false, message: "CONTEXT_DEV_API_KEY not configured." });
      }
      const provider = new ContextDevMonitorProvider({
        apiKey: auth.config.contextDevApiKey,
      });
      const limits = await provider.getActiveMonitorCount();
      return NextResponse.json({
        ok: true,
        message: `Context.dev OK: ${limits.used}/${limits.limit} monitors used (0 credits spent).`,
      });
    }

    if (probeParsed.data.action === "probe_bedrock") {
      if (!auth.config.awsBearerTokenBedrock) {
        return NextResponse.json({ ok: false, message: "AWS_BEARER_TOKEN_BEDROCK not configured." });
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
        language: "en",
        documentTitle: "Pricing",
        sourceUrl: v2.sourceUrl,
      });
      return NextResponse.json({
        ok: res.analysisStatus === "completed",
        message: `Bedrock (${res.model}): ${res.analysisStatus} | ${res.summary}`,
      });
    }

    if (probeParsed.data.action === "probe_resend") {
      if (!auth.config.resendApiKey) {
        return NextResponse.json({
          ok: false,
          message: "RESEND_API_KEY not configured.",
        });
      }
      const fromDomain = auth.config.emailFrom.split("@")[1]?.toLowerCase() ?? "";
      const domainsRes = await fetch("https://api.resend.com/domains", {
        headers: { Authorization: `Bearer ${auth.config.resendApiKey}` },
      });
      if (!domainsRes.ok) {
        return NextResponse.json({
          ok: false,
          message: `Resend API error HTTP ${domainsRes.status}. Check RESEND_API_KEY.`,
        });
      }
      const domainsJson = (await domainsRes.json()) as {
        data?: { name?: string; status?: string }[];
      };
      const verifiedDomains = (domainsJson.data ?? [])
        .filter((d) => d.status === "verified" && typeof d.name === "string")
        .map((d) => d.name!.toLowerCase());
      const domainOk =
        fromDomain === "resend.dev" || verifiedDomains.includes(fromDomain);
      return NextResponse.json({
        ok: domainOk && auth.config.emailProvider === "resend",
        message: domainOk
          ? `Resend OK: EMAIL_PROVIDER=${auth.config.emailProvider}, EMAIL_FROM=${auth.config.emailFrom} (verified domains: ${verifiedDomains.join(", ") || "none"}).`
          : `Resend domain mismatch: EMAIL_FROM uses "${fromDomain}" which is NOT verified in Resend. Verified domains: ${verifiedDomains.join(", ") || "none"}.`,
      });
    }

    if (probeParsed.data.action === "run_monitor_cycle") {
      const emailProvider = createEmailProviderFromConfig(auth.config);
      const summary = await runScheduledMonitorCycle({
        baselineStore: new InMemoryBaselineStore(),
        explainer: createExplainerFromConfig(auth.config),
        emailDispatcher: new IdempotentEmailDispatcher(emailProvider),
        emailProvider,
        appBaseUrl: auth.config.appBaseUrl,
      });
      return NextResponse.json({
        ok: !summary.skippedByKillSwitch,
        message: summary.skippedByKillSwitch
          ? "Monitor cycle skipped: Global Kill Switch is active."
          : `Monitor cycle done: checked=${summary.checked}, changes=${summary.changesDetected}, initialized=${summary.initializedBaselines}, preserved=${summary.preservedBaselines}, expired=${summary.expiredSubscriptions}.`,
      });
    }
  }

  return NextResponse.json({ error: "UNKNOWN_ACTION" }, { status: 400 });
}
