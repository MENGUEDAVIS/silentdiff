import { DOCUMENT_MODEL } from "./reading-model";
import { z } from "zod";

export class ConfigError extends Error {
  public readonly code = "INVALID_CONFIGURATION";
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/**
 * Strict literal boolean flag parser.
 * Accepts ONLY exact "true" or "false" (or undefined -> defaultValue).
 * Rejects ambiguous values such as "1", "yes", "TRUE", or whitespace-padded strings.
 */
export function literalFlag(
  name: string,
  raw: string | undefined,
  defaultValue = false,
): boolean {
  if (raw === undefined) {
    return defaultValue;
  }
  if (raw === "true") {
    return true;
  }
  if (raw === "false") {
    return false;
  }
  throw new ConfigError(
    `Invalid boolean flag ${name}: expected exact "true" or "false"`,
  );
}

const RawEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgres://silentdiff:silentdiff@localhost:5432/silentdiff"),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default("dev-only-session-secret-change-in-production"),
  ADMIN_ACCESS_KEY: z.string().min(8).default("local-admin-key-change-me"),
  CONTEXT_DEV_API_KEY: z.string().optional(),
  CONTEXT_DEV_WEBHOOK_SECRET: z.string().optional(),
  CONTEXT_OAUTH_CLIENT_ID: z.string().optional(),
  CONTEXT_OAUTH_CLIENT_SECRET: z.string().optional(),
  GOOGLE_ANDROID_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_OAUTH_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().trim().optional(),
  CRON_SECRET: z.string().optional(),
  CONTEXT_DEV_MONTHLY_CREDIT_CAP: z.coerce.number().int().min(0).default(10000),
  CONTEXT_DEV_MAX_ACTIVE_MONITORS: z.coerce.number().int().min(1).default(85),
  AI_PROVIDER: z
    .enum(["disabled", "anthropic", "openai", "gemini", "grok", "bedrock"])
    .default("disabled"),
  BYA_EMBEDDING_SOCKET: z
    .string()
    .max(100)
    .regex(/^\/[a-zA-Z0-9_./-]+\.sock$/u)
    .optional(),
  BYA_BEDROCK_DAILY_CAP: z.coerce
    .number()
    .int()
    .nonnegative()
    .safe()
    .default(0),
  AI_MODEL: z.string().optional(),
  BYA_DOCUMENT_MODEL: z.literal(DOCUMENT_MODEL).optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  XAI_API_KEY: z.string().optional(),
  AWS_REGION: z.string().optional(),
  AWS_BEARER_TOKEN_BEDROCK: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_PROVIDER: z.enum(["local", "resend"]).default("local"),
  EMAIL_FROM: z.string().email().default("alerts@silentdiff.example"),
});

export interface GoogleOAuthConfig {
  readonly clientId: string;
  readonly androidClientId?: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
}

export interface AppConfig {
  readonly nodeEnv: "development" | "test" | "production";
  readonly appBaseUrl: string;
  readonly databaseUrl: string;
  readonly sessionSecret: string;
  readonly adminAccessKey: string;
  readonly enableCountryHint?: boolean;
  readonly demoMode: boolean;
  readonly contextDevApiKey: string | undefined;
  readonly contextDevWebhookSecret: string | undefined;
  readonly contextOAuthClientId: string | undefined;
  readonly contextOAuthClientSecret: string | undefined;
  readonly googleOAuth?: GoogleOAuthConfig;
  readonly cronSecret: string | undefined;
  readonly contextDevMonthlyCreditCap: number;
  readonly contextDevMaxActiveMonitors: number;
  readonly enforcedLimits?: {
    readonly monthlyCreditCap?: number;
    readonly maxActiveMonitors?: number;
    readonly killSwitchActive: boolean;
  };
  readonly aiProvider:
    "disabled" | "anthropic" | "openai" | "gemini" | "grok" | "bedrock";
  readonly readingEmbeddingSocket?: string;
  readonly readingModelDailyCap: number;
  readonly readingDocumentModel?: typeof DOCUMENT_MODEL;
  readonly aiModel: string | undefined;
  readonly anthropicApiKey: string | undefined;
  readonly openaiApiKey: string | undefined;
  readonly geminiApiKey: string | undefined;
  readonly xaiApiKey: string | undefined;
  readonly awsRegion: string | undefined;
  readonly awsBearerTokenBedrock: string | undefined;
  readonly resendApiKey: string | undefined;
  readonly emailProvider: "local" | "resend";
  readonly emailFrom: string;
  readonly flags: {
    readonly importPopularSources: boolean;
    readonly enableReadingAi: boolean;
    readonly enableAiExplainer: boolean;
    readonly enableGoogleOAuth: boolean;
    readonly enableContextChanges: boolean;
    readonly enableGlobalKillSwitch: boolean;
    readonly enableBeforeYouAgree: boolean;
  };
}

export interface PublicConfig {
  readonly appBaseUrl: string;
}

// Only a public origin may be used for links, redirects and search metadata.
export function loadPublicConfig(
  env: Record<string, string | undefined> = process.env,
): PublicConfig {
  const raw = env.APP_BASE_URL ?? "http://localhost:3000";
  if (!URL.canParse(raw)) throw new ConfigError("Invalid APP_BASE_URL.");
  const url = new URL(raw);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^\/+$/.test(url.pathname)
  ) {
    throw new ConfigError("APP_BASE_URL must be an HTTP or HTTPS origin.");
  }
  // Next may move the demo to a free port when 3000 is taken. Use only
  // the server's own port, never Host or forwarded headers, for that case.
  if (
    env.NODE_ENV === "development" &&
    url.origin === "http://localhost:3000" &&
    literalFlag("SILENTDIFF_DEMO_MODE", env.SILENTDIFF_DEMO_MODE, true) &&
    !literalFlag("ENABLE_GOOGLE_OAUTH", env.ENABLE_GOOGLE_OAUTH, false) &&
    env.PORT &&
    /^[1-9]\d{0,4}$/.test(env.PORT) &&
    Number(env.PORT) <= 65535
  )
    url.port = env.PORT;
  return Object.freeze({ appBaseUrl: url.origin });
}

// Only expose an exact public Git commit ID in deployment health responses.
export function releaseRevision(
  env: Record<string, string | undefined> = process.env,
) {
  const revision = env.SILENTDIFF_RELEASE;
  return revision && /^[0-9a-f]{40}$/.test(revision) ? revision : undefined;
}

/** Public navigation and sitemap only. Does not validate secrets or database URLs. */
export function beforeYouAgreeEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const demoMode = literalFlag(
    "SILENTDIFF_DEMO_MODE",
    env.SILENTDIFF_DEMO_MODE,
    true,
  );
  return literalFlag(
    "ENABLE_BEFORE_YOU_AGREE",
    env.ENABLE_BEFORE_YOU_AGREE,
    demoMode,
  );
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): AppConfig {
  const parsed = RawEnvSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new ConfigError(`Configuration validation failed: ${details}`);
  }

  const demoMode = literalFlag(
    "SILENTDIFF_DEMO_MODE",
    env.SILENTDIFF_DEMO_MODE,
    true,
  );
  const enableBeforeYouAgree = beforeYouAgreeEnabled(env);
  const readingProviderReady =
    enableBeforeYouAgree &&
    !demoMode &&
    parsed.data.AI_PROVIDER === "bedrock" &&
    Boolean(parsed.data.AWS_BEARER_TOKEN_BEDROCK?.trim()) &&
    parsed.data.BYA_BEDROCK_DAILY_CAP > 0;
  const enableAiExplainer = literalFlag(
    "ENABLE_AI_EXPLAINER",
    env.ENABLE_AI_EXPLAINER,
    false,
  );
  const enableGoogleOAuth = literalFlag(
    "ENABLE_GOOGLE_OAUTH",
    env.ENABLE_GOOGLE_OAUTH,
    false,
  );
  const enableGlobalKillSwitch = literalFlag(
    "ENABLE_GLOBAL_KILL_SWITCH",
    env.ENABLE_GLOBAL_KILL_SWITCH,
    false,
  );

  if (!demoMode && !parsed.data.CONTEXT_DEV_API_KEY) {
    throw new ConfigError(
      "CONTEXT_DEV_API_KEY is required when SILENTDIFF_DEMO_MODE is false.",
    );
  }

  if (!demoMode && !env.DATABASE_URL?.trim()) {
    throw new ConfigError(
      "DATABASE_URL is required when SILENTDIFF_DEMO_MODE is false.",
    );
  }

  const exampleSecret = /^(dev-only-|replace-)/.test(
    parsed.data.SESSION_SECRET,
  );
  if (parsed.data.NODE_ENV === "production" && exampleSecret) {
    throw new ConfigError(
      "SESSION_SECRET must be set to a strong random value in production.",
    );
  }

  const { appBaseUrl } = loadPublicConfig(env);
  const origin = new URL(appBaseUrl);
  const clientId = parsed.data.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = parsed.data.GOOGLE_OAUTH_CLIENT_SECRET;
  const androidId = parsed.data.GOOGLE_ANDROID_CLIENT_ID;
  const androidClientId =
    androidId &&
    androidId !== clientId &&
    /^[a-zA-Z0-9_-]{1,200}\.apps\.googleusercontent\.com$/.test(androidId)
      ? androidId
      : undefined;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  const googleOAuth =
    enableGoogleOAuth &&
    !demoMode &&
    clientId &&
    clientSecret &&
    !exampleSecret &&
    (origin.protocol === "https:" || local)
      ? Object.freeze({
          clientId,
          androidClientId,
          clientSecret,
          redirectUri: appBaseUrl + "/api/auth/google/callback",
        })
      : undefined;
  return Object.freeze({
    nodeEnv: parsed.data.NODE_ENV,
    appBaseUrl,
    googleOAuth,
    databaseUrl: parsed.data.DATABASE_URL,
    sessionSecret: parsed.data.SESSION_SECRET,
    adminAccessKey: parsed.data.ADMIN_ACCESS_KEY,
    demoMode,
    enableCountryHint: literalFlag(
      "ENABLE_COUNTRY_HINT",
      env.ENABLE_COUNTRY_HINT,
      false,
    ),
    contextDevApiKey: parsed.data.CONTEXT_DEV_API_KEY || undefined,
    contextDevWebhookSecret:
      parsed.data.CONTEXT_DEV_WEBHOOK_SECRET || undefined,
    contextOAuthClientId: parsed.data.CONTEXT_OAUTH_CLIENT_ID || undefined,
    contextOAuthClientSecret:
      parsed.data.CONTEXT_OAUTH_CLIENT_SECRET || undefined,
    cronSecret: parsed.data.CRON_SECRET || undefined,
    contextDevMonthlyCreditCap: parsed.data.CONTEXT_DEV_MONTHLY_CREDIT_CAP,
    contextDevMaxActiveMonitors: parsed.data.CONTEXT_DEV_MAX_ACTIVE_MONITORS,
    enforcedLimits: Object.freeze({
      monthlyCreditCap:
        env.CONTEXT_DEV_MONTHLY_CREDIT_CAP === undefined
          ? undefined
          : parsed.data.CONTEXT_DEV_MONTHLY_CREDIT_CAP,
      maxActiveMonitors:
        env.CONTEXT_DEV_MAX_ACTIVE_MONITORS === undefined
          ? undefined
          : parsed.data.CONTEXT_DEV_MAX_ACTIVE_MONITORS,
      killSwitchActive: enableGlobalKillSwitch,
    }),
    aiProvider: parsed.data.AI_PROVIDER,
    readingEmbeddingSocket: parsed.data.BYA_EMBEDDING_SOCKET,
    readingModelDailyCap: parsed.data.BYA_BEDROCK_DAILY_CAP,
    readingDocumentModel: parsed.data.BYA_DOCUMENT_MODEL,
    aiModel: parsed.data.AI_MODEL || undefined,
    anthropicApiKey: parsed.data.ANTHROPIC_API_KEY || undefined,
    openaiApiKey: parsed.data.OPENAI_API_KEY || undefined,
    geminiApiKey: parsed.data.GEMINI_API_KEY || undefined,
    xaiApiKey: parsed.data.XAI_API_KEY || undefined,
    awsRegion: parsed.data.AWS_REGION || undefined,
    awsBearerTokenBedrock: parsed.data.AWS_BEARER_TOKEN_BEDROCK || undefined,
    resendApiKey: parsed.data.RESEND_API_KEY || undefined,
    emailProvider: parsed.data.EMAIL_PROVIDER,
    emailFrom: parsed.data.EMAIL_FROM,
    flags: Object.freeze({
      importPopularSources: literalFlag(
        "SILENTDIFF_IMPORT_POPULAR_SOURCES",
        env.SILENTDIFF_IMPORT_POPULAR_SOURCES,
      ),
      enableAiExplainer,
      enableGoogleOAuth,
      enableContextChanges: literalFlag(
        "ENABLE_CONTEXT_CHANGES",
        env.ENABLE_CONTEXT_CHANGES,
      ),
      enableGlobalKillSwitch,
      enableBeforeYouAgree,
      enableReadingAi:
        readingProviderReady &&
        (env.ENABLE_AI_EXPLAINER === undefined || enableAiExplainer),
    }),
  });
}
