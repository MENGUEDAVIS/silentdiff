import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ByokChangeExplainer } from "@/adapters/ai-explainer";
import { resolveCompanyIcon } from "@/adapters/brand-context-dev";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import {
  addCatalogueSource,
  getAdminAnalytics,
  getAdminSettings,
  listSharedSources,
  toggleSharedSourceStatus,
  updateAdminSettings,
} from "@/application/runtime-state";
import { loadConfig } from "@/config";
import { computeDeterministicDiff } from "@/domain/diff";
import { loadVerifiedFixture } from "@/fixtures/registry";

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
  action: z.enum(["probe_context", "probe_bedrock"]),
});

export async function GET() {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json({
    settings: getAdminSettings(),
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
  return NextResponse.json({
    settings: updateAdminSettings(parsed.data),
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
  }

  return NextResponse.json({ error: "UNKNOWN_ACTION" }, { status: 400 });
}
