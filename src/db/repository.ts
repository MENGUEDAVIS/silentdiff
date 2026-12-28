import { AdminSessionStore } from "./admin-sessions";
import { SavedFootprints } from "./footprints";
import { loadCompanyPages } from "@/application/company-brief";
import { ReadingProfiles } from "./reading-profiles";
import { ResearchMaps } from "./research-maps";
import { rankReadingVectors } from "./reading-vectors";
import { SuggestionStore } from "./suggestions";
import { LibraryStore } from "./library";
import {
  archiveReadingPages,
  writeReadingUsage,
  searchPublicPolicies,
  latestPublicPolicy,
  type ReadingUsage,
  type AiUsage,
  writeAiUsage,
} from "@/db/reading-usage";
import { READING_LIMIT } from "@/domain/supplied-reading";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { AccountMailStore } from "@/db/account-mail";
import { AccountDeletionStore } from "@/db/account-deletion";
import { GoogleAuthStore } from "@/db/google-auth";
import { UserSessionStore } from "@/db/user-sessions";
import {
  computeExpiryUtc,
  renewalDate,
  type SubscriptionAction,
} from "@/domain/subscription";
import type { DocumentCaptureRecord } from "@/domain/capture-quality";
import type { DeterministicDiffResult } from "@/domain/diff";
import { ChangeStore } from "@/db/changes";
import { MonitorNoticeStore } from "@/db/monitor-notices";
import { ContextCheckStore } from "@/db/context-changes";
import { readAdminOverview } from "@/db/admin-overview";
import type { AppConfig } from "@/config";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { DocumentCategory } from "@/domain/discovery";
import {
  belongsToDomain,
  publicDomain,
  validateAndNormalizePublicUrl,
} from "@/domain/url";
import { runTransaction, type DbPool, type DbQueryClient } from "@/db/pool";

export type RepositoryErrorCode =
  | "INVALID_INPUT"
  | "EMAIL_VERIFICATION_REQUIRED"
  | "KILL_SWITCH_ACTIVE"
  | "BUDGET_EXCEEDED"
  | "SUBSCRIPTION_LIMIT"
  | "ACTIVE_MONITORS_EXCEED_LIMIT"
  | "MONITOR_CONFIRMATION_PENDING"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "INTERNAL_ERROR";

export class RepositoryError extends Error {
  public readonly code: RepositoryErrorCode;

  constructor(code: RepositoryErrorCode, message: string) {
    super(message);
    this.name = "RepositoryError";
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Domain Records
// ---------------------------------------------------------------------------

export interface InstanceSettingsRecord {
  readonly id: 1;
  readonly monthlyCreditCap: number;
  readonly maxActiveMonitors: number;
  readonly defaultWindowDays: number;
  readonly allowPublicSignups: boolean;
  readonly killSwitchActive: boolean;
  readonly updatedAt: string;
}

export interface AdminRecord {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly passwordHash: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UserRecord {
  readonly googleLinked: boolean;
  readonly googlePictureUrl: string | null;
  readonly id: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly emailVerifiedAt: string | null;
  readonly displayName: string;
  readonly passwordHash: string | null;
  readonly preferredLocale: "en" | "fr";
  readonly alertLanguage: "en" | "fr";
  readonly emailAlertsEnabled: boolean;
  readonly role: "user" | "instance_admin";
  readonly status: "active" | "suspended";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SharedSourceRecord {
  readonly id: string;
  readonly usesContextChanges?: boolean;
  readonly recheckAt?: string | null;
  readonly lastFailedAt?: string | null;
  readonly companyName: string;
  readonly domain: string;
  readonly logoUrl: string;
  readonly invertInDark: boolean;
  readonly documentTitle: string;
  readonly category: DocumentCategory;
  readonly canonicalUrl: string;
  readonly contextMonitorId: string | null;
  readonly status: "active" | "paused";
  readonly checkFrequency: "daily" | "weekly";
  readonly lastCheckedAt: string | null;
  readonly lastBaselineQuality: string | null;
  readonly lastBaselineHash: string | null;
  readonly lastBaselineText: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ContextMonitorBindingRecord {
  readonly pausedByAdmin: boolean;
  readonly usesContextChanges?: boolean;
  readonly hasSubscribers?: boolean;
  readonly sourceId: string | null;
  readonly monitorId: string | null;
  readonly watchToken: string | null;
  readonly encryptedWebhookSecret: string | null;
  readonly state: "not_configured" | "active" | "paused" | "failed";
}

export interface ContextMonitorRouteRecord {
  readonly source: SharedSourceRecord;
  readonly providerMonitorId: string;
  readonly encryptedWebhookSecret: string;
}

export interface MonitorSubscriberRecord {
  readonly subscriptionId: string;
  readonly userId: string;
  readonly email: string;
  readonly alertLanguage: "en" | "fr";
  readonly emailAlertsEnabled: boolean;
  readonly status: UserSubscriptionStatus;
  readonly expiresAt: string;
}

export interface SharedSourceBaselineRecord {
  readonly id: string;
  readonly canonicalUrl: string;
  readonly contextMonitorId: string | null;
  readonly lastCheckedAt: string | null;
  readonly quality: string | null;
  readonly contentHash: string | null;
  readonly normalizedText: string | null;
}

export interface PersistedContextWebhookRecord {
  readonly deliveryId: string;
  readonly eventType: "change.detected" | "run.completed";
  readonly sourceId: string;
  readonly payloadJson: unknown;
  readonly attempts: number;
}

export interface DiscoveredDocumentRecord {
  readonly curated: boolean;
  readonly direct: boolean;
  readonly id: string;
  readonly companyName: string;
  readonly domain: string;
  readonly documentTitle: string;
  readonly category: DocumentCategory;
  readonly canonicalUrl: string;
  readonly description: string;
  readonly locale: string;
  readonly region: string;
  readonly createdAt: string;
}

export type UserSubscriptionStatus =
  "active" | "expiring" | "paused" | "expired" | "cancelled";

export interface UserSubscriptionRecord {
  readonly id: string;
  readonly userId: string;
  readonly sharedSourceId: string;
  readonly status: UserSubscriptionStatus;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UserSubscriptionWithSourceRecord extends UserSubscriptionRecord {
  readonly companyName: string;
  readonly domain: string;
  readonly logoUrl: string;
  readonly invertInDark: boolean;
  readonly documentTitle: string;
  readonly category: DocumentCategory;
  readonly canonicalUrl: string;
  readonly sourceStatus: "active" | "paused";
  readonly lastCheckedAt: string | null;
  readonly lastFailedAt: string | null;
  readonly checkFrequency: "daily" | "weekly";
  readonly recheckAt: string | null;
}

export interface DocumentSnapshotRecord {
  readonly id: string;
  readonly sharedSourceId: string;
  readonly capturedAt: string;
  readonly provenance: string;
  readonly quality: string;
  readonly httpStatus: number;
  readonly javascriptRendered: boolean;
  readonly browserActionsUsed: boolean;
  readonly contentHash: string;
  readonly normalizedText: string;
  readonly diagnostics: Record<string, unknown>;
}

export type AiAnalysisStatus = "disabled" | "pending" | "completed" | "failed";

export interface DetectedChangeRecord {
  readonly id: string;
  readonly sharedSourceId: string;
  readonly oldSnapshotId: string;
  readonly newSnapshotId: string;
  readonly addedCount: number;
  readonly removedCount: number;
  readonly diff: unknown;
  readonly aiStatus: AiAnalysisStatus;
  readonly aiModel: string | null;
  readonly aiSummary: string | null;
  readonly aiCitations: unknown;
  readonly detectedAt: string;
}

export type AuthTokenPurpose =
  "verify_email" | "reset_password" | "unsubscribe";

export interface AuthTokenRecord {
  readonly id: string;
  readonly userId: string;
  readonly purpose: AuthTokenPurpose;
  readonly tokenHash: string;
  readonly expiresAt: string;
  readonly consumedAt: string | null;
  readonly createdAt: string;
}

export interface OAuthConnectionRecord {
  readonly id: string;
  readonly userId: string;
  readonly provider: string;
  readonly externalUserId: string;
  readonly organizationId: string | null;
  readonly accessToken: string;
  readonly refreshToken: string | null;
  readonly scopes: string;
  readonly expiresAt: string | null;
  readonly updatedAt: string;
}

export interface WebhookDeliveryRecord {
  readonly deliveryId: string;
  readonly receivedAt: string;
  readonly eventType: string;
  readonly status: "received" | "processed" | "failed";
}

// ---------------------------------------------------------------------------
// Zod Input Validation Schemas
// ---------------------------------------------------------------------------

const DocumentCategorySchema = z.enum([
  "tos",
  "privacy",
  "pricing",
  "api",
  "licenses",
  "other",
]);

const LocaleSchema = z.enum(["en", "fr"]);

const IsoTimestampSchema = z.string().datetime({ offset: true });

export const UpdateInstanceSettingsSchema = z.strictObject({
  monthlyCreditCap: z.number().int().min(0).max(2147483647).optional(),
  maxActiveMonitors: z.number().int().min(1).max(2147483647).optional(),
  defaultWindowDays: z.number().int().min(7).max(90).optional(),
  allowPublicSignups: z.boolean().optional(),
  killSwitchActive: z.boolean().optional(),
});

export type UpdateInstanceSettingsInput = z.infer<
  typeof UpdateInstanceSettingsSchema
>;

export const CreateAdminSchema = z.object({
  id: z.string().trim().min(1).optional(),
  email: z.string().trim().email(),
  displayName: z.string().trim().min(1).max(120).default("Instance Operator"),
  passwordHash: z.string().min(1),
});

export type CreateAdminInput = z.input<typeof CreateAdminSchema>;

export const UpdateAdminProfileSchema = z.object({
  adminId: z.string().trim().min(1),
  displayName: z.string().trim().min(1).max(120).optional(),
  passwordHash: z.string().min(1).optional(),
});

export type UpdateAdminProfileInput = z.infer<typeof UpdateAdminProfileSchema>;

export const CreateUserSchema = z.object({
  email: z.string().trim().email(),
  displayName: z.string().trim().max(120).default(""),
  passwordHash: z.string().min(1).nullable().default(null),
  preferredLocale: LocaleSchema.default("en"),
  alertLanguage: LocaleSchema.default("fr"),
  emailAlertsEnabled: z.boolean().default(false),
  emailVerified: z.boolean().default(false),
});

export type CreateUserInput = z.input<typeof CreateUserSchema>;

export const UpdateUserProfileSchema = z.object({
  userId: z.string().trim().min(1),
  displayName: z.string().trim().min(1).max(120).optional(),
  alertLanguage: LocaleSchema.optional(),
  emailAlertsEnabled: z.boolean().optional(),
  passwordHash: z.string().min(1).optional(),
});

export type RotateUserSession = (
  user: Pick<UserRecord, "id" | "email">,
  sessions: UserSessionStore,
) => Promise<void>;

export type UpdateUserProfileInput = z.infer<typeof UpdateUserProfileSchema>;

export const UpsertSharedSourceSchema = z.object({
  companyName: z.string().trim().min(1).max(200),
  domain: z.string().trim().min(1).max(255),
  logoUrl: z.string().trim().min(1).default("/logo.png"),
  invertInDark: z.boolean().default(false),
  documentTitle: z.string().trim().min(1).max(255),
  category: DocumentCategorySchema,
  sourceUrl: z.string().trim().min(1),
  contextMonitorId: z.string().trim().min(1).nullable().optional(),
  status: z.enum(["active", "paused"]).default("active"),
  checkFrequency: z.enum(["daily", "weekly"]).default("daily"),
});

export type UpsertSharedSourceInput = z.input<typeof UpsertSharedSourceSchema>;

export const UpsertDiscoveredDocumentSchema = z.object({
  companyName: z.string().trim().min(1).max(200),
  domain: z.string().trim().min(1).max(255),
  documentTitle: z.string().trim().min(1).max(255),
  category: DocumentCategorySchema,
  sourceUrl: z.string().trim().min(1),
  description: z.string().max(500).default(""),
  locale: z.string().trim().min(2).max(16).default("en"),
  region: z.string().trim().min(2).max(64).default("Global"),
});

export type UpsertDiscoveredDocumentInput = z.input<
  typeof UpsertDiscoveredDocumentSchema
>;

export const UpdateSharedSourceBaselineSchema = z.object({
  sharedSourceId: z.string().trim().min(1),
  checkedAtIso: IsoTimestampSchema,
  quality: z.string().trim().min(1),
  contentHash: z.string().trim().min(1),
  normalizedText: z.string(),
  contextMonitorId: z.string().trim().min(1).nullable().optional(),
});

export type UpdateSharedSourceBaselineInput = z.infer<
  typeof UpdateSharedSourceBaselineSchema
>;

export const SubscribeUserToSourceSchema = z.object({
  useContextChanges: z.boolean().optional(),
  userId: z.string().trim().min(1),
  companyName: z.string().trim().min(1).max(200),
  domain: z.string().trim().max(255).default(""),
  logoUrl: z.string().trim().min(1).default("/logo.png"),
  invertInDark: z.boolean().default(false),
  documentTitle: z.string().trim().min(1).max(255),
  category: DocumentCategorySchema.default("pricing"),
  sourceUrl: z.string().trim().min(1),
  contextMonitorId: z.string().trim().min(1).optional(),
  contextWatchToken: z.string().trim().min(1).optional(),
  contextWebhookSecretEncrypted: z.string().trim().min(1).optional(),
  nowIso: IsoTimestampSchema.optional(),
});

export type SubscribeUserToSourceInput = z.input<
  typeof SubscribeUserToSourceSchema
>;

export const RecordSnapshotSchema = z.object({
  sharedSourceId: z.string().trim().min(1),
  capturedAtIso: IsoTimestampSchema.optional(),
  provenance: z.string().trim().min(1),
  quality: z.string().trim().min(1),
  httpStatus: z.number().int().min(0).max(999),
  javascriptRendered: z.boolean().default(false),
  browserActionsUsed: z.boolean().default(false),
  contentHash: z.string().trim().min(1),
  normalizedText: z.string(),
  diagnostics: z.record(z.string(), z.unknown()).default({}),
});

export type RecordSnapshotInput = z.input<typeof RecordSnapshotSchema>;

export const RecordDetectedChangeSchema = z.object({
  sharedSourceId: z.string().trim().min(1),
  oldSnapshotId: z.string().trim().min(1),
  newSnapshotId: z.string().trim().min(1),
  addedCount: z.number().int().min(0),
  removedCount: z.number().int().min(0),
  diff: z.unknown(),
  aiStatus: z
    .enum(["disabled", "pending", "completed", "failed"])
    .default("disabled"),
  aiModel: z.string().trim().min(1).nullable().default(null),
  aiSummary: z.string().nullable().default(null),
  aiCitations: z.unknown().nullable().default(null),
  detectedAtIso: IsoTimestampSchema.optional(),
});

export type RecordDetectedChangeInput = z.input<
  typeof RecordDetectedChangeSchema
>;

export const StoreAuthTokenSchema = z.object({
  userId: z.string().trim().min(1),
  purpose: z.enum(["verify_email", "reset_password", "unsubscribe"]),
  tokenHash: z.string().trim().min(16),
  expiresAtIso: IsoTimestampSchema,
});

export type StoreAuthTokenInput = z.infer<typeof StoreAuthTokenSchema>;

export const UpsertOAuthConnectionSchema = z.object({
  userId: z.string().trim().min(1),
  provider: z.string().trim().min(1).max(64),
  externalUserId: z.string().trim().min(1).max(255),
  organizationId: z.string().trim().min(1).nullable().default(null),
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).nullable().default(null),
  scopes: z.string().default(""),
  expiresAtIso: IsoTimestampSchema.nullable().default(null),
});

export type UpsertOAuthConnectionInput = z.input<
  typeof UpsertOAuthConnectionSchema
>;

// ---------------------------------------------------------------------------
// Raw PostgreSQL Row Shapes & Mappers
// ---------------------------------------------------------------------------

type PgTimestamp = Date | string;

interface InstanceSettingsRow {
  id: number;
  monthly_credit_cap: number;
  max_active_monitors: number;
  default_window_days: number;
  allow_public_signups: boolean;
  kill_switch_active: boolean;
  updated_at: PgTimestamp;
}

interface AdminRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  created_at: PgTimestamp;
  updated_at: PgTimestamp;
}

interface UserRow {
  google_linked: boolean;
  google_picture_url: string | null;
  id: string;
  email_normalized: string;
  email_verified: boolean;
  email_verified_at: PgTimestamp | null;
  display_name: string;
  password_hash: string | null;
  preferred_locale: "en" | "fr";
  alert_language: "en" | "fr";
  email_alerts_enabled: boolean;
  role: "user" | "instance_admin";
  status: "active" | "suspended";
  created_at: PgTimestamp;
  updated_at: PgTimestamp;
}

interface SharedSourceRow {
  id: string;
  uses_context_changes: boolean;
  recheck_at: PgTimestamp | null;
  last_failed_at: PgTimestamp | null;
  company_name: string;
  domain: string;
  logo_url: string;
  invert_in_dark: boolean;
  document_title: string;
  category: DocumentCategory;
  canonical_url: string;
  context_monitor_id: string | null;
  status: "active" | "paused";
  check_frequency: "daily" | "weekly";
  last_checked_at: PgTimestamp | null;
  last_baseline_quality: string | null;
  last_baseline_hash: string | null;
  last_baseline_text: string | null;
  created_at: PgTimestamp;
  updated_at: PgTimestamp;
  is_new?: boolean;
}

interface DiscoveredDocumentRow {
  discovered_by: string;
  id: string;
  company_name: string;
  domain: string;
  document_title: string;
  category: DocumentCategory;
  canonical_url: string;
  description: string;
  locale: string;
  region: string;
  created_at: PgTimestamp;
}

interface UserSubscriptionRow {
  id: string;
  user_id: string;
  shared_source_id: string;
  status: UserSubscriptionStatus;
  expires_at: PgTimestamp;
  created_at: PgTimestamp;
  updated_at: PgTimestamp;
}

interface UserSubscriptionWithSourceRow extends UserSubscriptionRow {
  company_name: string;
  domain: string;
  logo_url: string;
  invert_in_dark: boolean;
  document_title: string;
  category: DocumentCategory;
  canonical_url: string;
  source_status: "active" | "paused";
  last_checked_at: PgTimestamp | null;
  last_failed_at: PgTimestamp | null;
  check_frequency: "daily" | "weekly";
  recheck_at: PgTimestamp | null;
}

interface DocumentSnapshotRow {
  id: string;
  shared_source_id: string;
  captured_at: PgTimestamp;
  provenance: string;
  quality: string;
  http_status: number;
  javascript_rendered: boolean;
  browser_actions_used: boolean;
  content_hash: string;
  normalized_text: string;
  diagnostics_json: Record<string, unknown>;
}

interface DetectedChangeRow {
  id: string;
  shared_source_id: string;
  old_snapshot_id: string;
  new_snapshot_id: string;
  added_count: number;
  removed_count: number;
  diff_json: unknown;
  ai_status: AiAnalysisStatus;
  ai_model: string | null;
  ai_summary: string | null;
  ai_citations_json: unknown;
  detected_at: PgTimestamp;
}

interface AuthTokenRow {
  id: string;
  user_id: string;
  purpose: AuthTokenPurpose;
  token_hash: string;
  expires_at: PgTimestamp;
  consumed_at: PgTimestamp | null;
  created_at: PgTimestamp;
}

interface OAuthConnectionRow {
  id: string;
  user_id: string;
  provider: string;
  external_user_id: string;
  organization_id: string | null;
  access_token: string;
  refresh_token: string | null;
  scopes: string;
  expires_at: PgTimestamp | null;
  updated_at: PgTimestamp;
}

interface WebhookDeliveryRow {
  delivery_id: string;
  received_at: PgTimestamp;
  event_type: string;
  status: "received" | "processed" | "failed";
}

function toIso(value: PgTimestamp): string {
  return value instanceof Date ? value.toISOString() : value;
}

function toNullableIso(value: PgTimestamp | null): string | null {
  if (value === null) return null;
  return toIso(value);
}

function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    throw new RepositoryError("INVALID_INPUT", `Validation failed: ${details}`);
  }
  return parsed.data;
}

function mapInstanceSettings(row: InstanceSettingsRow): InstanceSettingsRecord {
  return {
    id: 1,
    monthlyCreditCap: row.monthly_credit_cap,
    maxActiveMonitors: row.max_active_monitors,
    defaultWindowDays: row.default_window_days,
    allowPublicSignups: row.allow_public_signups,
    killSwitchActive: row.kill_switch_active,
    updatedAt: toIso(row.updated_at),
  };
}

function mapAdmin(row: AdminRow): AdminRecord {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    passwordHash: row.password_hash,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapUser(row: UserRow): UserRecord {
  return {
    googleLinked: row.google_linked,
    googlePictureUrl: row.google_picture_url,
    id: row.id,
    email: row.email_normalized,
    emailVerified: row.email_verified,
    emailVerifiedAt: toNullableIso(row.email_verified_at),
    displayName: row.display_name,
    passwordHash: row.password_hash,
    preferredLocale: row.preferred_locale,
    alertLanguage: row.alert_language,
    emailAlertsEnabled: row.email_alerts_enabled,
    role: row.role,
    status: row.status,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapSharedSource(row: SharedSourceRow): SharedSourceRecord {
  return {
    id: row.id,
    usesContextChanges: row.uses_context_changes,
    recheckAt: toNullableIso(row.recheck_at),
    lastFailedAt: toNullableIso(row.last_failed_at),
    companyName: row.company_name,
    domain: row.domain,
    logoUrl: row.logo_url,
    invertInDark: row.invert_in_dark,
    documentTitle: row.document_title,
    category: row.category,
    canonicalUrl: row.canonical_url,
    contextMonitorId: row.context_monitor_id,
    status: row.status,
    checkFrequency: row.check_frequency,
    lastCheckedAt: toNullableIso(row.last_checked_at),
    lastBaselineQuality: row.last_baseline_quality,
    lastBaselineHash: row.last_baseline_hash,
    lastBaselineText: row.last_baseline_text,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapDiscoveredDocument(
  row: DiscoveredDocumentRow,
): DiscoveredDocumentRecord {
  return {
    id: row.id,
    companyName: row.company_name,
    domain: row.domain,
    documentTitle: row.document_title,
    category: row.category,
    canonicalUrl: row.canonical_url,
    description: row.description,
    curated: row.discovered_by === "admin",
    direct: row.discovered_by === "direct",
    locale: row.locale,
    region: row.region,
    createdAt: toIso(row.created_at),
  };
}

function mapUserSubscription(row: UserSubscriptionRow): UserSubscriptionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    sharedSourceId: row.shared_source_id,
    status: row.status,
    expiresAt: toIso(row.expires_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapUserSubscriptionWithSource(
  row: UserSubscriptionWithSourceRow,
): UserSubscriptionWithSourceRecord {
  return {
    ...mapUserSubscription(row),
    companyName: row.company_name,
    domain: row.domain,
    logoUrl: row.logo_url,
    invertInDark: row.invert_in_dark,
    documentTitle: row.document_title,
    category: row.category,
    canonicalUrl: row.canonical_url,
    sourceStatus: row.source_status,
    lastCheckedAt: toNullableIso(row.last_checked_at),
    lastFailedAt: toNullableIso(row.last_failed_at),
    checkFrequency: row.check_frequency,
    recheckAt: toNullableIso(row.recheck_at),
  };
}

function mapDocumentSnapshot(row: DocumentSnapshotRow): DocumentSnapshotRecord {
  return {
    id: row.id,
    sharedSourceId: row.shared_source_id,
    capturedAt: toIso(row.captured_at),
    provenance: row.provenance,
    quality: row.quality,
    httpStatus: row.http_status,
    javascriptRendered: row.javascript_rendered,
    browserActionsUsed: row.browser_actions_used,
    contentHash: row.content_hash,
    normalizedText: row.normalized_text,
    diagnostics: row.diagnostics_json ?? {},
  };
}

function mapDetectedChange(row: DetectedChangeRow): DetectedChangeRecord {
  return {
    id: row.id,
    sharedSourceId: row.shared_source_id,
    oldSnapshotId: row.old_snapshot_id,
    newSnapshotId: row.new_snapshot_id,
    addedCount: row.added_count,
    removedCount: row.removed_count,
    diff: row.diff_json,
    aiStatus: row.ai_status,
    aiModel: row.ai_model,
    aiSummary: row.ai_summary,
    aiCitations: row.ai_citations_json,
    detectedAt: toIso(row.detected_at),
  };
}

function mapAuthToken(row: AuthTokenRow): AuthTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    purpose: row.purpose,
    tokenHash: row.token_hash,
    expiresAt: toIso(row.expires_at),
    consumedAt: toNullableIso(row.consumed_at),
    createdAt: toIso(row.created_at),
  };
}

function mapOAuthConnection(row: OAuthConnectionRow): OAuthConnectionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider,
    externalUserId: row.external_user_id,
    organizationId: row.organization_id,
    accessToken: row.access_token,
    refreshToken: row.refresh_token,
    scopes: row.scopes,
    expiresAt: toNullableIso(row.expires_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapWebhookDelivery(row: WebhookDeliveryRow): WebhookDeliveryRecord {
  return {
    deliveryId: row.delivery_id,
    receivedAt: toIso(row.received_at),
    eventType: row.event_type,
    status: row.status,
  };
}

// ---------------------------------------------------------------------------
// PostgresRepository
// ---------------------------------------------------------------------------

const USER_SELECT_COLUMNS = `
  id,
  google_user_id IS NOT NULL AS google_linked,
  google_picture_url,
  email_normalized,
  email_verified,
  email_verified_at,
  display_name,
  password_hash,
  preferred_locale,
  alert_language,
  email_alerts_enabled,
  role,
  status,
  created_at,
  updated_at
`;

const SHARED_SOURCE_SELECT_COLUMNS = `
  id,
  uses_context_changes,
  recheck_at,
  last_failed_at,
  company_name,
  domain,
  logo_url,
  invert_in_dark,
  document_title,
  category,
  canonical_url,
  context_monitor_id,
  status,
  check_frequency,
  last_checked_at,
  last_baseline_quality,
  last_baseline_hash,
  last_baseline_text,
  created_at,
  updated_at
`;

// An expired watch stops being eligible immediately, even between worker cycles.
const WATCH_COLUMNS = `us.id,us.user_id,us.shared_source_id,
  CASE WHEN us.status IN ('active','expiring','paused') AND us.expires_at<=NOW()
    THEN 'expired' ELSE us.status END AS status,
  us.expires_at,us.created_at,us.updated_at,ss.company_name,ss.domain,ss.logo_url,
  ss.invert_in_dark,ss.document_title,ss.category,ss.canonical_url,
  ss.status AS source_status,ss.last_checked_at,ss.last_failed_at,ss.check_frequency,ss.recheck_at`;

const HAS_SUBSCRIBERS = `EXISTS (
  SELECT 1 FROM eligible_monitor_subscriptions e WHERE e.shared_source_id=shared_sources.id
)`;
const ACTIVE_MONITOR = `(context_monitor_id IS NOT NULL AND context_monitor_state='active')
  OR (uses_context_changes AND NOT paused_by_admin AND ${HAS_SUBSCRIBERS})`;

export class PostgresRepository {
  constructor(
    private readonly pool: DbPool,
    private readonly limits?: AppConfig["enforcedLimits"],
    private readonly db: Pick<DbPool, "query" | "withTransaction"> = pool,
  ) {
    this.researchMaps = new ResearchMaps(db);
    this.readingProfiles = new ReadingProfiles(db);
    this.library = new LibraryStore(db);
    this.footprints = new SavedFootprints(db);
    this.suggestions = new SuggestionStore(db);
    this.changes = new ChangeStore(db);
    this.contextChecks = new ContextCheckStore(db);
    this.monitorNotices = new MonitorNoticeStore(db);
    this.accountMail = new AccountMailStore(db);
    this.accountDeletion = new AccountDeletionStore(db);
    this.google = new GoogleAuthStore(db);
    this.sessions = new UserSessionStore(db);
    this.adminSessions = new AdminSessionStore(db);
  }

  public readonly researchMaps: ResearchMaps;
  public readonly readingProfiles: ReadingProfiles;
  public readonly library: LibraryStore;
  public readonly footprints: SavedFootprints;
  public readonly suggestions: SuggestionStore;
  public readonly changes: ChangeStore;
  public readonly contextChecks: ContextCheckStore;
  public readonly monitorNotices: MonitorNoticeStore;
  public readonly accountMail: AccountMailStore;
  public readonly accountDeletion: AccountDeletionStore;
  public readonly google: GoogleAuthStore;
  public readonly sessions: UserSessionStore;
  public readonly adminSessions: AdminSessionStore;

  private effectiveSettings(row: InstanceSettingsRow): InstanceSettingsRecord {
    const settings = mapInstanceSettings(row);
    return {
      ...settings,
      monthlyCreditCap: Math.min(
        settings.monthlyCreditCap,
        this.limits?.monthlyCreditCap ?? Infinity,
      ),
      maxActiveMonitors: Math.min(
        settings.maxActiveMonitors,
        this.limits?.maxActiveMonitors ?? Infinity,
      ),
      killSwitchActive:
        settings.killSwitchActive || Boolean(this.limits?.killSwitchActive),
    };
  }

  public async assertVerifiedUser(userId: string): Promise<void> {
    const user = await this.findUserById(userId);
    if (
      !user?.emailVerifiedAt ||
      !user.emailVerified ||
      user.status !== "active"
    ) {
      throw new RepositoryError(
        "EMAIL_VERIFICATION_REQUIRED",
        "A confirmed email address is required.",
      );
    }
  }

  // -------------------------------------------------------------------------
  // Instance Settings (singleton id = 1)
  // -------------------------------------------------------------------------

  public async getInstanceSettings(): Promise<InstanceSettingsRecord> {
    const result = await this.db.query<InstanceSettingsRow>(
      `SELECT id, monthly_credit_cap, max_active_monitors, default_window_days,
              allow_public_signups, kill_switch_active, updated_at
       FROM instance_settings
       WHERE id = 1`,
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError(
        "NOT_FOUND",
        "Singleton instance_settings row (id = 1) is missing. Run database migrations first.",
      );
    }
    return this.effectiveSettings(row);
  }

  public async updateInstanceSettings(
    patch: UpdateInstanceSettingsInput,
    operator?: { id: string; passwordHash: string; tokenHash: string },
  ): Promise<InstanceSettingsRecord> {
    const validated = parseOrThrow(UpdateInstanceSettingsSchema, patch);
    if (
      validated.maxActiveMonitors !== undefined &&
      !validated.killSwitchActive
    ) {
      if (this.db === this.pool) {
        return this.withContextMonitorLocks([], (locked) =>
          locked.updateInstanceSettings(validated, operator),
        );
      }
      const { rows } = await this.db.query<{ active: number }>(
        `SELECT COUNT(*)::int AS active FROM shared_sources WHERE ${ACTIVE_MONITOR}`,
      );
      if (!rows[0] || rows[0].active > validated.maxActiveMonitors) {
        throw new RepositoryError(
          "ACTIVE_MONITORS_EXCEED_LIMIT",
          "Pause active monitors before lowering the limit.",
        );
      }
    }
    const result = await this.db.query<InstanceSettingsRow>(
      `WITH authorized AS (
         SELECT a.id FROM admins a JOIN admin_sessions s ON s.admin_id=a.id
         WHERE a.id=$6 AND a.password_hash=$7 AND s.token_hash=$8 AND s.expires_at>now()
         FOR UPDATE OF a,s
       ), changed AS (
       UPDATE instance_settings
       SET monthly_credit_cap = COALESCE($1, monthly_credit_cap),
           max_active_monitors = COALESCE($2, max_active_monitors),
           default_window_days = COALESCE($3, default_window_days),
           allow_public_signups = COALESCE($4, allow_public_signups),
           kill_switch_active = COALESCE($5, kill_switch_active),
           updated_at = NOW()
       WHERE id = 1 AND ($6::text IS NULL OR EXISTS (SELECT 1 FROM authorized))
       RETURNING id, monthly_credit_cap, max_active_monitors, default_window_days,
                 allow_public_signups, kill_switch_active, updated_at
       ), logged AS (
         INSERT INTO audit_events(actor_id,action,target_type,target_id,metadata_json)
         SELECT authorized.id,'admin.settings_changed','instance_settings',changed.id::text,
                jsonb_build_object('fields',$9::text[])
         FROM authorized CROSS JOIN changed
       ) SELECT * FROM changed`,
      [
        validated.monthlyCreditCap ?? null,
        validated.maxActiveMonitors ?? null,
        validated.defaultWindowDays ?? null,
        validated.allowPublicSignups ?? null,
        validated.killSwitchActive ?? null,
        operator?.id ?? null,
        operator?.passwordHash ?? null,
        operator?.tokenHash ?? null,
        Object.keys(validated),
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError(
        "NOT_FOUND",
        "Singleton instance_settings row (id = 1) not found.",
      );
    }
    return this.effectiveSettings(row);
  }

  // -------------------------------------------------------------------------
  // Admins (strictly separate admins table)
  // -------------------------------------------------------------------------

  public getAdminOverview() {
    return readAdminOverview(this.db);
  }

  public async findAdminByEmail(email: string): Promise<AdminRecord | null> {
    const normalized = parseOrThrow(
      z.string().trim().email(),
      email,
    ).toLowerCase();
    const result = await this.db.query<AdminRow>(
      `SELECT id, email, display_name, password_hash, created_at, updated_at
       FROM admins
       WHERE email = $1`,
      [normalized],
    );
    const row = result.rows[0];
    return row ? mapAdmin(row) : null;
  }

  public async createAdmin(input: CreateAdminInput): Promise<AdminRecord> {
    const validated = parseOrThrow(CreateAdminSchema, input);
    const id = validated.id ?? `adm_${randomUUID()}`;
    const normalizedEmail = validated.email.toLowerCase();

    const result = await this.db.query<AdminRow>(
      `INSERT INTO admins (id, email, display_name, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, display_name, password_hash, created_at, updated_at`,
      [id, normalizedEmail, validated.displayName, validated.passwordHash],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError(
        "INTERNAL_ERROR",
        "Failed to create admin account.",
      );
    }
    return mapAdmin(row);
  }

  public async updateAdminProfile(
    input: UpdateAdminProfileInput,
    expectedHash?: string,
  ): Promise<AdminRecord | null> {
    const validated = parseOrThrow(UpdateAdminProfileSchema, input);
    const result = await this.db.query<AdminRow>(
      `UPDATE admins
       SET display_name = COALESCE($2, display_name),
           password_hash = COALESCE($3, password_hash),
           updated_at = NOW()
       WHERE id = $1 AND ($4::text IS NULL OR password_hash=$4)
       RETURNING id, email, display_name, password_hash, created_at, updated_at`,
      [
        validated.adminId,
        validated.displayName ?? null,
        validated.passwordHash ?? null,
        expectedHash ?? null,
      ],
    );
    const row = result.rows[0];
    return row ? mapAdmin(row) : null;
  }

  // -------------------------------------------------------------------------
  // Users
  // -------------------------------------------------------------------------

  public async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = parseOrThrow(
      z.string().trim().email(),
      email,
    ).toLowerCase();
    const result = await this.db.query<UserRow>(
      `SELECT ${USER_SELECT_COLUMNS}
       FROM users
       WHERE email_normalized = $1`,
      [normalized],
    );
    const row = result.rows[0];
    return row ? mapUser(row) : null;
  }

  public async findUserById(userId: string): Promise<UserRecord | null> {
    const id = parseOrThrow(z.string().trim().min(1), userId);
    const result = await this.db.query<UserRow>(
      `SELECT ${USER_SELECT_COLUMNS}
       FROM users
       WHERE id = $1`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapUser(row) : null;
  }

  public async authenticateContextUser(input: {
    subject: string;
    email: string;
    displayName: string;
    locale: "fr" | "en";
  }): Promise<UserRecord | null> {
    const { subject, email, displayName, locale } = input;
    return this.db.withTransaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `context-account:${subject}`,
      ]);
      const existing = await tx.query<
        UserRow & { context_user_id: string | null }
      >(
        `SELECT ${USER_SELECT_COLUMNS},context_user_id FROM users
         WHERE context_user_id=$1 OR email_normalized=$2 FOR UPDATE`,
        [subject, email],
      );
      const user = existing.rows[0];
      if (user) {
        if (
          existing.rows.length !== 1 ||
          user.status !== "active" ||
          user.email_normalized !== email ||
          (user.google_linked && !user.context_user_id) ||
          !user.email_verified ||
          !user.email_verified_at ||
          (user.context_user_id && user.context_user_id !== subject)
        )
          return null;
        if (!user.context_user_id)
          await tx.query(
            "UPDATE users SET context_user_id=$2,updated_at=NOW() WHERE id=$1",
            [user.id, subject],
          );
        return mapUser(user);
      }
      const created = await tx.query<UserRow>(
        `INSERT INTO users(email_normalized,display_name,context_user_id,preferred_locale,alert_language,email_verified,email_verified_at)
         SELECT $1,$2,$3,$4,$4,TRUE,NOW() FROM instance_settings WHERE id=1 AND allow_public_signups
         ON CONFLICT DO NOTHING RETURNING ${USER_SELECT_COLUMNS}`,
        [email, displayName, subject, locale],
      );
      return created.rows[0] ? mapUser(created.rows[0]) : null;
    });
  }

  public async createUser(input: CreateUserInput): Promise<UserRecord> {
    const validated = parseOrThrow(CreateUserSchema, input);
    const normalizedEmail = validated.email.toLowerCase();
    const result = await this.db.query<UserRow>(
      `INSERT INTO users (
         email_normalized,
         display_name,
         password_hash,
         preferred_locale,
         alert_language,
         email_alerts_enabled,
         email_verified,
         email_verified_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN NOW() ELSE NULL END)
       RETURNING ${USER_SELECT_COLUMNS}`,
      [
        normalizedEmail,
        validated.displayName,
        validated.passwordHash,
        validated.preferredLocale,
        validated.alertLanguage,
        validated.emailAlertsEnabled,
        validated.emailVerified,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError(
        "INTERNAL_ERROR",
        "Failed to create user account.",
      );
    }
    return mapUser(row);
  }

  public async markUserEmailVerified(
    userId: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<UserRecord | null> {
    const id = parseOrThrow(z.string().trim().min(1), userId);
    const validNow = parseOrThrow(IsoTimestampSchema, nowIso);
    const result = await this.db.query<UserRow>(
      `UPDATE users
       SET email_verified = TRUE,
           email_verified_at = COALESCE(email_verified_at, $2::timestamptz),
           updated_at = NOW()
       WHERE id = $1 AND status='active'
       RETURNING ${USER_SELECT_COLUMNS}`,
      [id, validNow],
    );
    const row = result.rows[0];
    return row ? mapUser(row) : null;
  }

  public async updateUserProfile(
    input: UpdateUserProfileInput,
    change?: { previousHash: string; rotate?: RotateUserSession },
  ): Promise<UserRecord | null> {
    const validated = parseOrThrow(UpdateUserProfileSchema, input);
    const write = async (client: DbQueryClient) => {
      const result = await client.query<UserRow>(
        `UPDATE users
       SET display_name = COALESCE($2, display_name),
           alert_language = COALESCE($3, alert_language),
           email_alerts_enabled = COALESCE($4, email_alerts_enabled),
           password_hash = COALESCE($5, password_hash),
           password_changed_at = CASE WHEN $5::text IS NULL THEN password_changed_at ELSE NOW() END,
           updated_at = NOW()
       WHERE id = $1 AND status='active' AND role='user'
         AND ($5::text IS NULL OR password_hash=$6)
       RETURNING ${USER_SELECT_COLUMNS}`,
        [
          validated.userId,
          validated.displayName ?? null,
          validated.alertLanguage ?? null,
          validated.emailAlertsEnabled ?? null,
          validated.passwordHash ?? null,
          change?.previousHash ?? null,
        ],
      );
      const row = result.rows[0];
      return row ? mapUser(row) : null;
    };
    if (!validated.passwordHash) return write(this.db);
    return this.db.withTransaction(async (tx) => {
      const user = await write(tx);
      if (!user) return null;
      await this.revokePasswordAccess(tx, user.id);
      await change?.rotate?.(
        { id: user.id, email: user.email },
        new UserSessionStore(tx),
      );
      return user;
    });
  }

  private async revokePasswordAccess(tx: DbQueryClient, id: string) {
    await tx.query(
      "DELETE FROM auth_tokens WHERE user_id=$1 AND purpose='reset_password' AND consumed_at IS NULL",
      [id],
    );
    await tx.query(
      "UPDATE sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL",
      [id],
    );
  }

  // -------------------------------------------------------------------------
  // Shared Sources
  // -------------------------------------------------------------------------

  public async addAdminSource(
    input: UpsertSharedSourceInput,
  ): Promise<boolean> {
    return (await this.addAdminSources([input])) === 1;
  }

  public async addAdminSources(
    inputs: readonly UpsertSharedSourceInput[],
  ): Promise<number> {
    const rows = inputs.map((input) => {
      const data = parseOrThrow(UpsertSharedSourceSchema, input);
      const { canonicalUrl, hostname } = validateAndNormalizePublicUrl(
        data.sourceUrl,
      );
      const domain = data.domain.toLowerCase();
      if (!belongsToDomain(hostname, domain))
        throw new RepositoryError("INVALID_INPUT", "Invalid source domain.");
      return {
        company: data.companyName,
        domain,
        title: data.documentTitle,
        category: data.category,
        url: canonicalUrl,
        logo: data.logoUrl,
        invert: data.invertInDark,
      };
    });
    // A single statement makes a batch atomic. Never publish an existing
    // private submission or change its monitoring state on a URL conflict.
    const result = await this.db.query(
      `INSERT INTO shared_sources
        (company_name, domain, document_title, category, canonical_url, logo_url, invert_in_dark, listed_by_admin)
       SELECT company, domain, title, category, url, logo, invert, TRUE
       FROM jsonb_to_recordset($1::jsonb)
         AS pages(company text, domain text, title text, category text, url text, logo text, invert boolean)
       ORDER BY url
       ON CONFLICT (canonical_url) DO NOTHING`,
      [JSON.stringify(rows)],
    );
    return result.rowCount ?? 0;
  }

  public async listCatalogueEntries(urls: readonly string[]) {
    const result = await this.db.query<{
      id: string;
      sourceUrl: string;
      pausedByAdmin: boolean;
    }>(
      `SELECT id, canonical_url AS "sourceUrl", paused_by_admin AS "pausedByAdmin"
       FROM shared_sources WHERE listed_by_admin AND canonical_url=ANY($1::text[])`,
      [urls],
    );
    return result.rows;
  }

  public async upsertSharedSource(
    input: UpsertSharedSourceInput,
  ): Promise<SharedSourceRecord> {
    const validated = parseOrThrow(UpsertSharedSourceSchema, input);
    const normalizedUrl = validateAndNormalizePublicUrl(validated.sourceUrl);
    return this.upsertSharedSourceWithClient(this.db, {
      companyName: validated.companyName,
      domain: validated.domain.toLowerCase(),
      logoUrl: validated.logoUrl,
      invertInDark: validated.invertInDark,
      documentTitle: validated.documentTitle,
      category: validated.category,
      canonicalUrl: normalizedUrl.canonicalUrl,
      contextMonitorId: validated.contextMonitorId ?? null,
      contextWatchToken: null,
      contextWebhookSecretEncrypted: null,
      status: validated.status,
      checkFrequency: validated.checkFrequency,
    }).then((res) => res.source);
  }

  // Reuse the durable publisher-only retry path. A concurrent scheduler may
  // consume a request, so never reset the last successful check or its hash.
  public async requestActiveRechecks(now: Date) {
    if (this.limits?.killSwitchActive) return 0;
    const result = await this.db.query(
      `UPDATE shared_sources SET recheck_at=$1::timestamptz
       WHERE status='active' AND NOT paused_by_admin AND recheck_at IS NULL
         AND (last_checked_at IS NULL OR last_checked_at <= $1::timestamptz - interval '5 minutes')
         AND ${HAS_SUBSCRIBERS}
         AND EXISTS (SELECT 1 FROM instance_settings WHERE id=1 AND NOT kill_switch_active)`,
      [now],
    );
    return result.rowCount ?? 0;
  }

  public async listMonitorTargets() {
    const { rows } = await this.db.query<{
      sourceId: string;
      companyName: string;
      documentTitle: string;
      sourceUrl: string;
      status: "active" | "paused";
      checkFrequency: "daily" | "weekly";
      lastCheck: PgTimestamp | null;
      recheck: PgTimestamp | null;
      bound: boolean;
    }>(`SELECT id AS "sourceId",company_name AS "companyName",document_title AS "documentTitle",
         canonical_url AS "sourceUrl",status,check_frequency AS "checkFrequency",last_checked_at AS "lastCheck",
         context_monitor_id IS NOT NULL AS bound, recheck_at AS recheck
       FROM shared_sources s
       WHERE s.context_monitor_id IS NOT NULL OR EXISTS (
         SELECT 1 FROM eligible_monitor_subscriptions e WHERE e.shared_source_id=s.id
       )
       ORDER BY last_checked_at NULLS FIRST, created_at`);
    return rows.map(({ lastCheck, recheck, ...source }) => ({
      ...source,
      lastCheckedAtIso: toNullableIso(lastCheck),
      recheckAt: toNullableIso(recheck),
    }));
  }

  public async setAdminSourcePause(sourceId: string, paused: boolean) {
    const result = await this.db.query(
      `UPDATE shared_sources SET paused_by_admin=$2,
         status=CASE WHEN $2 THEN 'paused'
                     WHEN context_monitor_id IS NULL OR context_monitor_state='active' THEN 'active'
                     ELSE 'paused' END, updated_at=NOW()
       WHERE id=$1`,
      [sourceId, paused],
    );
    if (result.rowCount !== 1)
      throw new RepositoryError("NOT_FOUND", "Unknown source.");
  }

  public async monitoringDemand(sourceId: string, includeLibrary = true) {
    const { rows } = await this.db.query<{
      active: number;
      ended_at: Date | null;
      pinned: boolean;
    }>(
      `SELECT (SELECT COUNT(*)::int FROM eligible_monitor_subscriptions WHERE shared_source_id=s.id) AS active,
         (SELECT MAX(expires_at) FROM user_subscriptions
          WHERE shared_source_id=s.id AND status IN ('expired','active','expiring') AND expires_at<=NOW()) AS ended_at,
         (EXISTS (SELECT 1 FROM sources WHERE canonical_url=s.canonical_url AND visibility='public_catalogue') OR ($2 AND EXISTS(SELECT 1 FROM library_demand WHERE url=s.canonical_url AND permanent))) AS pinned
       FROM shared_sources s WHERE s.id=$1`,
      [sourceId, includeLibrary],
    );
    const demand = rows[0];
    if (!demand)
      throw new RepositoryError("NOT_FOUND", "Missing monitored source.");
    return demand;
  }

  public async listSharedSources(): Promise<readonly SharedSourceRecord[]> {
    const result = await this.db.query<SharedSourceRow>(
      `SELECT ${SHARED_SOURCE_SELECT_COLUMNS}
       FROM shared_sources
       ORDER BY created_at DESC`,
    );
    return result.rows.map(mapSharedSource);
  }

  public async getSharedSource(
    sourceId: string,
  ): Promise<SharedSourceRecord | null> {
    const id = parseOrThrow(z.string().trim().min(1), sourceId);
    const result = await this.db.query<SharedSourceRow>(
      `SELECT ${SHARED_SOURCE_SELECT_COLUMNS}
       FROM shared_sources
       WHERE id = $1`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapSharedSource(row) : null;
  }

  public async getContextMonitorBinding(
    sourceUrl: string,
  ): Promise<ContextMonitorBindingRecord> {
    const canonicalUrl = validateAndNormalizePublicUrl(sourceUrl).canonicalUrl;
    const result = await this.db.query<{
      id: string;
      context_monitor_id: string | null;
      context_watch_token: string | null;
      context_webhook_secret_encrypted: string | null;
      context_monitor_state: ContextMonitorBindingRecord["state"];
      paused_by_admin: boolean;
      uses_context_changes: boolean;
      has_subscribers: boolean;
    }>(
      `SELECT id, context_monitor_id, context_watch_token,
              context_webhook_secret_encrypted, context_monitor_state, paused_by_admin,
              uses_context_changes, ${HAS_SUBSCRIBERS} AS has_subscribers
       FROM shared_sources
       WHERE canonical_url = $1`,
      [canonicalUrl],
    );
    const row = result.rows[0];
    return {
      sourceId: row?.id ?? null,
      monitorId: row?.context_monitor_id ?? null,
      watchToken: row?.context_watch_token ?? null,
      encryptedWebhookSecret: row?.context_webhook_secret_encrypted ?? null,
      state: row?.context_monitor_state ?? "not_configured",
      pausedByAdmin: row?.paused_by_admin ?? false,
      usesContextChanges: row?.uses_context_changes ?? false,
      hasSubscribers: row?.has_subscribers ?? false,
    };
  }

  public async getContextMonitorRoute(
    watchToken: string,
  ): Promise<ContextMonitorRouteRecord | null> {
    const token = parseOrThrow(z.string().trim().min(1).max(128), watchToken);
    const result = await this.db.query<
      SharedSourceRow & {
        context_monitor_id: string | null;
        context_webhook_secret_encrypted: string | null;
      }
    >(
      `SELECT ${SHARED_SOURCE_SELECT_COLUMNS},
              context_webhook_secret_encrypted
       FROM shared_sources
       WHERE context_watch_token = $1`,
      [token],
    );
    const row = result.rows[0];
    if (!row?.context_monitor_id || !row.context_webhook_secret_encrypted) {
      return null;
    }
    return {
      source: mapSharedSource(row),
      providerMonitorId: row.context_monitor_id,
      encryptedWebhookSecret: row.context_webhook_secret_encrypted,
    };
  }

  public async getSharedSourceBaseline(
    sourceId: string,
  ): Promise<SharedSourceBaselineRecord | null> {
    const id = parseOrThrow(z.string().trim().min(1), sourceId);
    const result = await this.db.query<{
      id: string;
      canonical_url: string;
      context_monitor_id: string | null;
      last_checked_at: PgTimestamp | null;
      last_baseline_quality: string | null;
      last_baseline_hash: string | null;
      last_baseline_text: string | null;
    }>(
      `SELECT id, canonical_url, context_monitor_id, last_checked_at,
              last_baseline_quality, last_baseline_hash, last_baseline_text
       FROM shared_sources
       WHERE id = $1`,
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      canonicalUrl: row.canonical_url,
      contextMonitorId: row.context_monitor_id,
      lastCheckedAt: toNullableIso(row.last_checked_at),
      quality: row.last_baseline_quality,
      contentHash: row.last_baseline_hash,
      normalizedText: row.last_baseline_text,
    };
  }

  public async listMonitorSubscribers(
    sourceId: string,
  ): Promise<readonly MonitorSubscriberRecord[]> {
    const id = parseOrThrow(z.string().trim().min(1), sourceId);
    const result = await this.db.query<{
      subscription_id: string;
      user_id: string;
      email_normalized: string;
      alert_language: "en" | "fr";
      email_alerts_enabled: boolean;
      status: UserSubscriptionStatus;
      expires_at: PgTimestamp;
    }>(
      `SELECT subscription_id, user_id, email_normalized,
              alert_language, email_alerts_enabled, status, expires_at
       FROM eligible_monitor_subscriptions
       WHERE shared_source_id = $1 ORDER BY created_at`,
      [id],
    );
    return result.rows.map((row) => ({
      subscriptionId: row.subscription_id,
      userId: row.user_id,
      email: row.email_normalized,
      alertLanguage: row.alert_language,
      emailAlertsEnabled: row.email_alerts_enabled,
      status: row.status,
      expiresAt: toIso(row.expires_at),
    }));
  }

  public async getDiscoveredDocumentsByIds(
    ids: readonly string[],
  ): Promise<readonly DiscoveredDocumentRecord[]> {
    const validIds = parseOrThrow(
      z
        .array(z.string().trim().min(1))
        .min(1)
        .max(3)
        .refine((values) => new Set(values).size === values.length),
      ids,
    );
    const result = await this.db.query<DiscoveredDocumentRow>(
      `SELECT id, company_name, domain, document_title, category, canonical_url,
              description, locale, region, created_at, discovered_by
       FROM discovery_candidates
       WHERE id::text = ANY($1::text[])`,
      [validIds],
    );
    return result.rows.map(mapDiscoveredDocument);
  }

  public async withContextMonitorLocks<T>(
    sourceUrls: readonly string[],
    callback: (locked: PostgresRepository) => Promise<T>,
    options: { readonly reserveCapacityLock?: boolean } = {},
  ): Promise<T> {
    const canonicalUrls = [
      ...new Set(
        sourceUrls.map(
          (url) => validateAndNormalizePublicUrl(url).canonicalUrl,
        ),
      ),
    ].sort();
    const lockKeys = [
      ...(options.reserveCapacityLock === false
        ? []
        : ["context-monitor-capacity"]),
      ...canonicalUrls.map((url) => `context-monitor:${url}`),
    ];
    if (this.db !== this.pool) {
      throw new Error("Cannot nest monitor locks.");
    }
    const deadline = Date.now() + 30_000;
    do {
      const client = await this.pool.connect();
      let acquired = 0;
      try {
        for (const key of lockKeys) {
          const result = await client.query<{ locked: boolean }>(
            "SELECT pg_try_advisory_lock(hashtext($1)) AS locked",
            [key],
          );
          if (!result.rows[0]?.locked) break;
          acquired++;
        }
        if (acquired === lockKeys.length) {
          // Session locks span provider calls without holding an open transaction.
          // All nested queries and short transactions reuse this one connection.
          const locked = new PostgresRepository(this.pool, this.limits, {
            query: client.query,
            withTransaction: (fn) => runTransaction(client, fn),
          });
          return await callback(locked);
        }
      } finally {
        let discarded = true;
        try {
          await client.query("SELECT pg_advisory_unlock_all()");
          discarded = false;
        } finally {
          client.release(discarded);
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    } while (Date.now() < deadline);
    throw new RepositoryError(
      "RATE_LIMITED",
      "Monitor operation is busy. Retry shortly.",
    );
  }

  // Activations and resumptions hold the capacity lock through the provider call.
  // Recheck the same quota under a user row lock in the transaction that writes it.
  public async assertUserCapacity(
    userId: string,
    urls: readonly string[],
    client?: DbQueryClient,
  ) {
    const check = async (tx: DbQueryClient) => {
      const user = await tx.query(
        "SELECT id FROM users WHERE id=$1 AND email_verified AND email_verified_at IS NOT NULL AND status='active' FOR UPDATE",
        [userId],
      );
      if (!user.rowCount)
        throw new RepositoryError(
          "EMAIL_VERIFICATION_REQUIRED",
          "A verified email is required.",
        );
      const { rows } = await tx.query<{ canonical_url: string }>(
        `SELECT s.canonical_url FROM user_subscriptions us JOIN shared_sources s ON s.id=us.shared_source_id
         WHERE us.user_id=$1 AND us.status IN ('active','expiring') AND us.expires_at>NOW()`,
        [userId],
      );
      const current = new Set(rows.map((row) => row.canonical_url));
      const next = new Set([
        ...current,
        ...urls.map((url) => validateAndNormalizePublicUrl(url).canonicalUrl),
      ]);
      if (next.size === current.size) return;
      const catalogue = new Set(
        PUBLIC_CATALOGUE_COMPANIES.flatMap((company) =>
          company.documents.map(
            (doc) =>
              validateAndNormalizePublicUrl(doc.officialUrl).canonicalUrl,
          ),
        ),
      );
      const custom = [...next].filter((url) => !catalogue.has(url));
      const curated =
        custom.length > 3
          ? await tx.query(
              "SELECT id FROM shared_sources WHERE listed_by_admin AND canonical_url=ANY($1::text[])",
              [custom],
            )
          : null;
      if (next.size > 10 || custom.length - (curated?.rows.length ?? 0) > 3) {
        throw new RepositoryError(
          "SUBSCRIPTION_LIMIT",
          "Active subscription limit reached.",
        );
      }
    };
    if (client) return check(client);
    return this.db.withTransaction(check);
  }

  public async assertContextMonitorCapacity(
    additionalMonitors: number,
  ): Promise<void> {
    const additional = parseOrThrow(
      z.number().int().min(0).max(3),
      additionalMonitors,
    );
    const settingsResult = await this.db.query<{
      max_active_monitors: number;
      kill_switch_active: boolean;
    }>(
      `SELECT max_active_monitors, kill_switch_active
       FROM instance_settings
       WHERE id = 1`,
    );
    const settings = settingsResult.rows[0];
    if (!settings) {
      throw new RepositoryError(
        "NOT_FOUND",
        "Instance monitoring limits are unavailable.",
      );
    }
    if (settings.kill_switch_active || this.limits?.killSwitchActive) {
      throw new RepositoryError(
        "KILL_SWITCH_ACTIVE",
        "Global kill switch is active. New monitors are blocked.",
      );
    }
    const usedResult = await this.db.query<{ monitor_count: number | string }>(
      `SELECT COUNT(*) + (SELECT COUNT(*) FROM pending_monitor_creations) AS monitor_count
       FROM shared_sources
       WHERE ${ACTIVE_MONITOR}`,
    );
    const used = Number(usedResult.rows[0]?.monitor_count ?? Number.NaN);
    if (
      !Number.isInteger(used) ||
      used + additional >
        Math.min(
          settings.max_active_monitors,
          this.limits?.maxActiveMonitors ?? Infinity,
        )
    ) {
      throw new RepositoryError(
        "BUDGET_EXCEEDED",
        "The configured active Context.dev monitor limit would be exceeded.",
      );
    }
  }

  public async setContextMonitorState(
    sourceId: string,
    state: "active" | "paused" | "failed",
    client: DbQueryClient = this.db,
  ): Promise<void> {
    const id = parseOrThrow(z.string().trim().min(1), sourceId);
    const validState = parseOrThrow(
      z.enum(["active", "paused", "failed"]),
      state,
    );
    const result = await client.query(
      `UPDATE shared_sources
       SET context_monitor_state = $2,
           status = CASE WHEN $2 = 'active' THEN 'active' ELSE 'paused' END,
           updated_at = NOW()
       WHERE id = $1 AND context_monitor_id IS NOT NULL`,
      [id, validState],
    );
    if (result.rowCount !== 1) {
      throw new RepositoryError(
        "NOT_FOUND",
        "Context.dev monitor binding could not be updated.",
      );
    }
  }

  public async countActiveMonitorSubscribers(
    sourceId: string,
    excludeSubscriptionId?: string,
  ): Promise<number> {
    const id = parseOrThrow(z.string().trim().min(1), sourceId);
    const result = await this.db.query<{ subscriber_count: number | string }>(
      `SELECT COUNT(*) AS subscriber_count
       FROM eligible_monitor_subscriptions WHERE shared_source_id = $1 AND subscription_id IS DISTINCT FROM $2::uuid`,
      [id, excludeSubscriptionId ?? null],
    );
    const count = Number(result.rows[0]?.subscriber_count ?? Number.NaN);
    if (!Number.isInteger(count) || count < 0) {
      throw new RepositoryError(
        "INTERNAL_ERROR",
        "Active monitor subscriber count is unavailable.",
      );
    }
    return count;
  }

  public async getContextWebhookEventStatus(
    deliveryId: string,
  ): Promise<"received" | "processing" | "processed" | "failed" | null> {
    const id = parseOrThrow(z.string().trim().min(1), deliveryId);
    const result = await this.db.query<{
      status: "received" | "processing" | "processed" | "failed";
    }>(`SELECT status FROM webhook_deliveries WHERE delivery_id = $1`, [id]);
    return result.rows[0]?.status ?? null;
  }

  public async persistContextWebhookEvent(input: {
    readonly deliveryId: string;
    readonly eventType: "change.detected" | "run.completed";
    readonly watchToken: string;
    readonly sourceId: string;
    readonly payloadSha256: string;
    readonly payloadJson: unknown;
  }): Promise<{ readonly duplicate: boolean }> {
    const validated = {
      deliveryId: parseOrThrow(z.string().trim().min(1), input.deliveryId),
      eventType: parseOrThrow(
        z.enum(["change.detected", "run.completed"]),
        input.eventType,
      ),
      watchToken: parseOrThrow(
        z.string().trim().min(1).max(128),
        input.watchToken,
      ),
      sourceId: parseOrThrow(z.string().trim().min(1), input.sourceId),
      payloadSha256: parseOrThrow(
        z.string().regex(/^[a-f0-9]{64}$/),
        input.payloadSha256,
      ),
      payloadJson: JSON.stringify(input.payloadJson),
    };
    const inserted = await this.db.query<{ delivery_id: string }>(
      `INSERT INTO webhook_deliveries (
         delivery_id, event_type, watch_route_token, shared_source_id,
         payload_sha256, payload_json, status
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'received')
       ON CONFLICT (delivery_id) DO NOTHING
       RETURNING delivery_id`,
      [
        validated.deliveryId,
        validated.eventType,
        validated.watchToken,
        validated.sourceId,
        validated.payloadSha256,
        validated.payloadJson,
      ],
    );
    if (inserted.rows[0]) return { duplicate: false };
    const existing = await this.db.query<{ payload_sha256: string | null }>(
      `SELECT payload_sha256 FROM webhook_deliveries WHERE delivery_id = $1`,
      [validated.deliveryId],
    );
    if (existing.rows[0]?.payload_sha256 !== validated.payloadSha256) {
      throw new RepositoryError(
        "INVALID_INPUT",
        "A Context.dev event ID was reused with a different payload.",
      );
    }
    return { duplicate: true };
  }

  public async deferContextWebhookEvent(deliveryId: string) {
    await this.db.query(
      `UPDATE webhook_deliveries SET status='received',processing_started_at=NULL,attempts=GREATEST(0,attempts-1)
       WHERE delivery_id=$1 AND status='processing'`,
      [deliveryId],
    );
  }

  // Limit automatic retries. A newly signed provider delivery can still recover a failed event.
  public async pendingWebhookIds(): Promise<readonly string[]> {
    const { rows } = await this.db.query<{ delivery_id: string }>(
      `SELECT delivery_id FROM webhook_deliveries
       WHERE shared_source_id IS NOT NULL AND payload_json IS NOT NULL AND attempts < 5
         AND EXISTS (SELECT 1 FROM shared_sources s WHERE s.id=shared_source_id AND s.status='active' AND NOT s.paused_by_admin)
         AND (status IN ('received','failed')
              OR (status='processing' AND processing_started_at < NOW()-INTERVAL '5 minutes'))
       ORDER BY received_at LIMIT 20`,
    );
    return rows.map((row) => row.delivery_id);
  }

  public async claimContextWebhookEvent(
    deliveryId: string,
  ): Promise<PersistedContextWebhookRecord | null> {
    const id = parseOrThrow(z.string().trim().min(1), deliveryId);
    const result = await this.db.query<{
      delivery_id: string;
      event_type: "change.detected" | "run.completed";
      shared_source_id: string;
      payload_json: unknown;
      attempts: number;
    }>(
      `UPDATE webhook_deliveries
       SET status = 'processing',
           attempts = attempts + 1,
           processing_started_at = NOW(),
           last_error = NULL
       WHERE delivery_id = $1 AND shared_source_id IS NOT NULL AND payload_json IS NOT NULL
         AND (
           status IN ('received', 'failed')
           OR (status = 'processing'
               AND processing_started_at < NOW() - INTERVAL '5 minutes')
         )
       RETURNING delivery_id, event_type, shared_source_id, payload_json, attempts`,
      [id],
    );
    const row = result.rows[0];
    if (!row?.shared_source_id || !row.payload_json) return null;
    return {
      deliveryId: row.delivery_id,
      eventType: row.event_type,
      sourceId: row.shared_source_id,
      payloadJson: row.payload_json,
      attempts: row.attempts,
    };
  }

  public async completeContextWebhookEvent(deliveryId: string): Promise<void> {
    const result = await this.db.query(
      `UPDATE webhook_deliveries
       SET status = 'processed', processed_at = NOW(),
           processing_started_at = NULL, last_error = NULL
       WHERE delivery_id = $1 AND status = 'processing'`,
      [parseOrThrow(z.string().trim().min(1), deliveryId)],
    );
    if (result.rowCount !== 1) {
      throw new RepositoryError(
        "NOT_FOUND",
        "Context.dev webhook event could not be marked processed.",
      );
    }
  }

  public async failContextWebhookEvent(
    deliveryId: string,
    error: string,
  ): Promise<void> {
    await this.db.query(
      `UPDATE webhook_deliveries
       SET status = 'failed', processing_started_at = NULL, last_error = $2
       WHERE delivery_id = $1 AND status = 'processing'`,
      [
        parseOrThrow(z.string().trim().min(1), deliveryId),
        parseOrThrow(z.string().trim().min(1).max(1000), error),
      ],
    );
  }

  public async upsertDiscoveredDocuments(
    inputs: readonly UpsertDiscoveredDocumentInput[],
    origin: "domain" | "direct",
  ): Promise<readonly DiscoveredDocumentRecord[]> {
    if (inputs.length > 6) {
      throw new RepositoryError(
        "INVALID_INPUT",
        "At most six discovered documents can be stored per request.",
      );
    }

    return this.db.withTransaction(async (tx) => {
      const records: DiscoveredDocumentRecord[] = [];
      for (const input of inputs) {
        const validated = parseOrThrow(UpsertDiscoveredDocumentSchema, input);
        const normalizedUrl = validateAndNormalizePublicUrl(
          validated.sourceUrl,
        );
        const result = await tx.query<DiscoveredDocumentRow>(
          `INSERT INTO discovered_documents (
             company_name, domain, document_title, category, canonical_url,
             description, locale, region, discovered_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (canonical_url)
           DO UPDATE SET
             company_name = EXCLUDED.company_name,
             domain = EXCLUDED.domain,
             document_title = EXCLUDED.document_title,
             category = EXCLUDED.category,
             description = EXCLUDED.description,
             locale = EXCLUDED.locale,
             region = EXCLUDED.region,
             discovered_by = CASE WHEN EXCLUDED.discovered_by='domain' THEN 'domain'
                                   ELSE discovered_documents.discovered_by END,
             updated_at = NOW()
           WHERE discovered_documents.discovered_by <> 'domain'
              OR (EXCLUDED.discovered_by='domain' AND discovered_documents.domain=EXCLUDED.domain)
           RETURNING id, company_name, domain, document_title, category,
                     canonical_url, description, locale, region, created_at, discovered_by`,
          [
            validated.companyName,
            validated.domain.toLowerCase(),
            validated.documentTitle,
            validated.category,
            normalizedUrl.canonicalUrl,
            validated.description,
            validated.locale,
            validated.region,
            origin,
          ],
        );
        // A direct submission or a different publisher must not rewrite the
        // shared title, owner or topic. The conflict has locked that row.
        const row =
          result.rows[0] ??
          (
            await tx.query<DiscoveredDocumentRow>(
              `SELECT id, company_name, domain, document_title, category, canonical_url,
                  description, locale, region, created_at, discovered_by
           FROM discovered_documents WHERE canonical_url=$1`,
              [normalizedUrl.canonicalUrl],
            )
          ).rows[0];
        if (!row) {
          throw new RepositoryError(
            "INTERNAL_ERROR",
            "Failed to persist a discovered document.",
          );
        }
        if (
          origin === "domain" &&
          row.domain !== validated.domain.toLowerCase()
        ) {
          await tx.query(
            "INSERT INTO discovery_publishers(domain,document_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
            [validated.domain.toLowerCase(), row.id],
          );
        }
        records.push(mapDiscoveredDocument(row));
      }
      return records;
    });
  }

  public async listDiscoveredDocuments(params: {
    readonly domain: string;
    readonly categories: readonly DocumentCategory[];
  }): Promise<readonly DiscoveredDocumentRecord[]> {
    const result = await this.db.query<DiscoveredDocumentRow>(
      `SELECT id, company_name, domain, document_title, category, canonical_url,
              description, locale, region, created_at, discovered_by
       FROM discovery_candidates
       WHERE (domain = $1 OR id IN (SELECT document_id FROM discovery_publishers WHERE domain = $1))
         AND category = ANY($2::text[])
         AND discovered_by IN ('domain','admin')
       ORDER BY (discovered_by='admin') DESC, created_at DESC
       LIMIT 100`,
      [params.domain.toLowerCase(), [...params.categories]],
    );
    return result.rows.map(mapDiscoveredDocument);
  }

  private async recordDiscoveryRequest(
    tx: DbQueryClient,
    requestUserId: string,
  ) {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "discovery-user:" + requestUserId,
    ]);
    const count = await tx.query<{ request_count: number | string }>(
      `SELECT COUNT(*) AS request_count FROM discovery_requests
           WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '1 hour'`,
      [requestUserId],
    );
    const requests = Number(count.rows[0]?.request_count);
    if (!Number.isSafeInteger(requests) || requests >= 5) {
      throw new RepositoryError(
        "RATE_LIMITED",
        "Discovery request limit reached.",
      );
    }
    await tx.query("INSERT INTO discovery_requests (user_id) VALUES ($1)", [
      requestUserId,
    ]);
  }

  // A homepage read and any paid fallback share one hourly search slot.
  public async beginSiteDiscovery(userId: string): Promise<void> {
    await this.assertVerifiedUser(userId);
    if ((await this.getInstanceSettings()).killSwitchActive) {
      throw new RepositoryError("KILL_SWITCH_ACTIVE", "Monitoring is paused.");
    }
    await this.db.withTransaction((tx) =>
      this.recordDiscoveryRequest(tx, userId),
    );
  }

  // Readings, discovery and scheduled checks compete for the same UTC monthly allowance.
  private async reserveCredits(input: {
    operation: "discovery" | "monitor" | "context_changes" | "reading";
    credits: number;
    periodMonth: string;
    requestUserId?: string;
    referenceId?: string;
    watchToken?: string;
  }): Promise<{
    readonly reservationId: string;
    readonly newlyReserved?: boolean;
  }> {
    const { operation, credits, periodMonth, requestUserId, referenceId } =
      input;
    return this.db.withTransaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `context-budget:${periodMonth}`,
      ]);
      if (requestUserId) await this.recordDiscoveryRequest(tx, requestUserId);
      const settings = await tx.query<InstanceSettingsRow>(
        "SELECT monthly_credit_cap, kill_switch_active FROM instance_settings WHERE id = 1 FOR SHARE",
      );
      const row = settings.rows[0];
      if (
        !row ||
        typeof row.kill_switch_active !== "boolean" ||
        !Number.isSafeInteger(row.monthly_credit_cap)
      ) {
        throw new RepositoryError(
          "INTERNAL_ERROR",
          "Credit limits are unavailable.",
        );
      }
      if (row.kill_switch_active || this.limits?.killSwitchActive) {
        throw new RepositoryError(
          "KILL_SWITCH_ACTIVE",
          "Monitoring is paused.",
        );
      }
      const cap = Math.min(
        row.monthly_credit_cap,
        this.limits?.monthlyCreditCap ?? Infinity,
      );
      const usage = await tx.query<{
        used_credits: number | string;
        existing: string | null;
        price_mismatch: boolean;
      }>(
        `SELECT COALESCE(SUM(CASE WHEN status = 'reserved' THEN credits_reserved
                 ELSE COALESCE(credits_actual, credits_reserved) END), 0) AS used_credits,
                BOOL_OR(credits_actual>credits_reserved) AS price_mismatch,
                MAX(id::text) FILTER (WHERE operation = $3 AND reference_id = $2
                  AND (status = 'reserved' OR $3 = 'context_changes')) AS existing
         FROM budget_ledger WHERE period_month = $1 AND status <> 'refunded'`,
        [periodMonth, referenceId ?? null, operation],
      );
      const used = Number(usage.rows[0]?.used_credits);
      const existing = usage.rows[0]?.existing;
      if (operation === "context_changes" && existing)
        throw new RepositoryError(
          "RATE_LIMITED",
          "A check was already reserved today.",
        );
      if (
        (usage.rows[0]?.price_mismatch && !existing) ||
        !Number.isSafeInteger(used) ||
        used < 0 ||
        cap <= 0 ||
        used + (existing ? 0 : credits) > cap
      ) {
        throw new RepositoryError(
          "BUDGET_EXCEEDED",
          "Monthly credit limit reached.",
        );
      }
      let reservationId = existing;
      if (!reservationId) {
        const reservation = await tx.query<{ id: string }>(
          `INSERT INTO budget_ledger(period_month,operation,credits_reserved,status,reference_id)
           VALUES ($1,$2,$3,'reserved',$4) RETURNING id`,
          [periodMonth, operation, credits, referenceId ?? null],
        );
        reservationId = reservation.rows[0]?.id ?? null;
        if (!reservationId)
          throw new RepositoryError(
            "INTERNAL_ERROR",
            "Could not reserve credits.",
          );
      }
      if (input.watchToken) {
        const pending = await tx.query(
          `INSERT INTO pending_monitor_creations(source_hash,reservation_id,watch_token)
           VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,
          [referenceId, reservationId, input.watchToken],
        );
        if (pending.rowCount !== 1)
          throw new RepositoryError(
            "MONITOR_CONFIRMATION_PENDING",
            "An earlier creation is awaiting confirmation.",
          );
        return { reservationId, newlyReserved: !existing };
      }
      return { reservationId };
    });
  }

  public reserveContextChangeCredits(sourceUrl: string, now: Date) {
    const day = now.toISOString().slice(0, 10);
    return this.reserveCredits({
      operation: "context_changes",
      credits: 1,
      periodMonth: day.slice(0, 7),
      referenceId:
        validateAndNormalizePublicUrl(sourceUrl).configFingerprint + ":" + day,
    });
  }

  public reserveReadingCredits(domain: string, now: Date, libraryUrl?: string) {
    // Keep each rendering reservation independent, even for the same URL.
    publicDomain(domain);
    return this.reserveCredits({
      operation: "reading",
      referenceId: libraryUrl
        ? validateAndNormalizePublicUrl(libraryUrl).configFingerprint +
          ":" +
          randomUUID()
        : undefined,
      credits: 1,
      periodMonth: now.toISOString().slice(0, 7),
    });
  }

  public reserveDiscoveryCredits(
    credits: number,
    userId: string,
    firstCall = true,
  ) {
    return this.reserveCredits({
      operation: "discovery",
      credits: parseOrThrow(z.number().int().min(1).max(3), credits),
      periodMonth: new Date().toISOString().slice(0, 7),
      requestUserId: firstCall
        ? parseOrThrow(z.string().trim().min(1), userId)
        : undefined,
    });
  }

  // One exact page check per UTC day, including the first run. No URL in the ledger.
  public reserveMonitorCredits(
    sourceUrl: string,
    now: Date,
    watchToken?: string,
  ) {
    const lastDay = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0),
    );
    return this.reserveCredits({
      operation: "monitor",
      watchToken,
      credits: lastDay.getUTCDate() - now.getUTCDate() + 1,
      periodMonth: now.toISOString().slice(0, 7),
      referenceId: validateAndNormalizePublicUrl(sourceUrl).configFingerprint,
    });
  }

  public async unconfirmedCreationCount() {
    const { rows } = await this.db.query<{ total: number }>(
      "SELECT COUNT(*)::int AS total FROM pending_monitor_creations",
    );
    return rows[0]?.total ?? 0;
  }

  public async claimUnconfirmedCreations() {
    const { rows } = await this.db.query<{
      reservationId: string;
      watchToken: string;
      sourceHash: string;
    }>(
      `UPDATE pending_monitor_creations SET attempts=attempts+1, next_attempt_at=NOW()+INTERVAL '5 minutes'
       WHERE source_hash IN (SELECT source_hash FROM pending_monitor_creations
         WHERE attempts<5 AND next_attempt_at<=NOW() ORDER BY created_at LIMIT 10)
       RETURNING reservation_id AS "reservationId",watch_token AS "watchToken",source_hash AS "sourceHash"`,
    );
    return rows;
  }

  public async endUnboundCreation(
    watchToken: string,
    outcome: "refused" | "uncertain" | "reused",
  ) {
    await this.db.query(
      `WITH ended AS (DELETE FROM pending_monitor_creations WHERE watch_token=$1 RETURNING reservation_id)
       UPDATE budget_ledger SET
         status=CASE WHEN $2='refused' THEN 'refunded' ELSE status END,
         reference_id=CASE WHEN $2='uncertain' THEN NULL ELSE reference_id END
       WHERE id IN (SELECT reservation_id FROM ended) AND operation='monitor' AND status IN ('reserved','unconfirmed')`,
      [watchToken, outcome],
    );
  }

  // Retain the full estimate until a receipt arrives. Monitor envelopes
  // cover the rest of their UTC month, unlike individual web requests.
  public async expireCreditReservations(now: Date) {
    const result = await this.db.query(
      `WITH due AS (
         SELECT id FROM budget_ledger WHERE status='reserved' AND (
           (operation IN ('reading','discovery','context_changes')
             AND created_at <= $1::timestamptz - INTERVAL '1 hour')
           OR (operation='monitor' AND period_month < $2)
         ) ORDER BY created_at,id LIMIT 200 FOR UPDATE SKIP LOCKED
       )
       UPDATE budget_ledger SET status='unconfirmed' FROM due
       WHERE budget_ledger.id=due.id`,
      [now, now.toISOString().slice(0, 7)],
    );
    return result.rowCount ?? 0;
  }

  public async settleWebCredits(
    reservationId: string,
    actualCredits: number,
  ): Promise<void> {
    const amount = parseOrThrow(z.number().int().min(0), actualCredits);
    // A higher-than-quoted cost is still a real charge. Keep it in the ledger
    // and block subsequent reservations instead of silently undercounting.
    const result = await this.db.query<{ credits_reserved: number }>(
      `UPDATE budget_ledger SET credits_actual = $2, status = 'settled'
       WHERE id = $1 AND operation IN ('discovery','context_changes','reading') AND status IN ('reserved','unconfirmed')
       RETURNING credits_reserved`,
      [reservationId, amount],
    );
    if (!result.rows[0]) {
      // A concurrent settlement may have committed while UPDATE waited.
      const replay = await this.db.query(
        `SELECT 1 FROM budget_ledger WHERE id=$1 AND status='settled'
         AND operation IN ('discovery','context_changes','reading')
         AND credits_actual=$2 AND credits_actual<=credits_reserved`,
        [reservationId, amount],
      );
      if (replay.rowCount === 1) return;
    }
    if (!result.rows[0] || amount > result.rows[0].credits_reserved) {
      throw new RepositoryError(
        "BUDGET_EXCEEDED",
        "Usage exceeds the available reservation.",
      );
    }
  }

  public async updateSharedSourceBaseline(
    input: UpdateSharedSourceBaselineInput,
    client: DbQueryClient = this.db,
  ): Promise<SharedSourceRecord | null> {
    const validated = parseOrThrow(UpdateSharedSourceBaselineSchema, input);
    const result = await client.query<SharedSourceRow>(
      `UPDATE shared_sources
       SET last_checked_at = $2::timestamptz,
           last_baseline_quality = $3,
           last_baseline_hash = $4,
           last_baseline_text = $5,
           context_monitor_id = COALESCE($6, context_monitor_id),
           updated_at = NOW()
       WHERE id = $1
       RETURNING ${SHARED_SOURCE_SELECT_COLUMNS}`,
      [
        validated.sharedSourceId,
        validated.checkedAtIso,
        validated.quality,
        validated.contentHash,
        validated.normalizedText,
        validated.contextMonitorId ?? null,
      ],
    );
    const row = result.rows[0];
    return row ? mapSharedSource(row) : null;
  }

  public async markSharedSourceChecked(
    sourceId: string,
    checkedAtIso: string,
  ): Promise<void> {
    const id = parseOrThrow(z.string().trim().min(1), sourceId);
    const checkedAt = parseOrThrow(IsoTimestampSchema, checkedAtIso);
    const result = await this.db.query(
      `UPDATE shared_sources
       SET last_checked_at = GREATEST(last_checked_at, $2::timestamptz), updated_at = NOW()
       WHERE id = $1`,
      [id, checkedAt],
    );
    if (result.rowCount !== 1) {
      throw new RepositoryError(
        "NOT_FOUND",
        "Monitored source could not be marked checked.",
      );
    }
  }

  // -------------------------------------------------------------------------
  // User Subscriptions (transactional shared-source deduplication)
  // -------------------------------------------------------------------------

  private async finishBinding(tx: DbQueryClient, token?: string) {
    if (token) {
      await tx.query(
        "DELETE FROM pending_monitor_creations WHERE watch_token=$1",
        [token],
      );
    }
  }
  async bindLibraryMonitor(input: Omit<SubscribeUserToSourceInput, "userId">) {
    const data = parseOrThrow(
      SubscribeUserToSourceSchema.omit({ userId: true }),
      input,
    );
    const { canonicalUrl } = validateAndNormalizePublicUrl(data.sourceUrl);
    if (
      !data.contextMonitorId ||
      !data.contextWatchToken ||
      !data.contextWebhookSecretEncrypted
    )
      throw new RepositoryError("INVALID_INPUT", "Incomplete library binding.");
    return this.db.withTransaction(async (tx) => {
      const allowed = await tx.query(
        "SELECT 1 FROM library_demand WHERE url=$1 AND permanent AND EXISTS(SELECT 1 FROM instance_settings WHERE id=1 AND NOT kill_switch_active)",
        [canonicalUrl],
      );
      if (!allowed.rowCount || this.limits?.killSwitchActive)
        throw new RepositoryError(
          "KILL_SWITCH_ACTIVE",
          "Library activation stopped.",
        );
      const result = await this.upsertSharedSourceWithClient(tx, {
        ...data,
        canonicalUrl,
        contextMonitorId: data.contextMonitorId ?? null,
        contextWatchToken: data.contextWatchToken ?? null,
        contextWebhookSecretEncrypted:
          data.contextWebhookSecretEncrypted ?? null,
        status: "active",
        checkFrequency: "daily",
      });
      await this.finishBinding(tx, data.contextWatchToken);
      return { sharedSource: result.source, subscription: null };
    });
  }

  public async subscribeUserToSource(
    input: SubscribeUserToSourceInput,
  ): Promise<{
    readonly sharedSource: SharedSourceRecord;
    readonly subscription: UserSubscriptionRecord;
    readonly reusedSharedSource: boolean;
  }> {
    const validated = parseOrThrow(SubscribeUserToSourceSchema, input);
    const normalizedUrl = validateAndNormalizePublicUrl(validated.sourceUrl);
    const effectiveDomain = (
      validated.domain || normalizedUrl.hostname.replace(/^www\./, "")
    ).toLowerCase();
    const nowDate = validated.nowIso ? new Date(validated.nowIso) : new Date();

    return this.db.withTransaction(async (tx) => {
      const settingsResult = await tx.query<
        Pick<InstanceSettingsRow, "default_window_days" | "kill_switch_active">
      >(
        `SELECT default_window_days, kill_switch_active
         FROM instance_settings
         WHERE id = 1`,
      );
      const settingsRow = settingsResult.rows[0];
      if (!settingsRow) {
        throw new RepositoryError(
          "NOT_FOUND",
          "Singleton instance_settings row (id = 1) is missing.",
        );
      }
      if (settingsRow.kill_switch_active || this.limits?.killSwitchActive) {
        throw new RepositoryError(
          "KILL_SWITCH_ACTIVE",
          "Global kill switch is active. New subscriptions are temporarily paused.",
        );
      }

      await this.assertUserCapacity(
        validated.userId,
        [normalizedUrl.canonicalUrl],
        tx,
      );
      const upsertedSource = await this.upsertSharedSourceWithClient(tx, {
        companyName: validated.companyName,
        domain: effectiveDomain,
        logoUrl: validated.logoUrl,
        invertInDark: validated.invertInDark,
        documentTitle: validated.documentTitle,
        category: validated.category,
        canonicalUrl: normalizedUrl.canonicalUrl,
        contextMonitorId: validated.contextMonitorId ?? null,
        useContextChanges: validated.useContextChanges,
        contextWatchToken: validated.contextWatchToken ?? null,
        contextWebhookSecretEncrypted:
          validated.contextWebhookSecretEncrypted ?? null,
        status: "active",
        checkFrequency: "daily",
      });

      const expiresAtIso = computeExpiryUtc(
        nowDate,
        settingsRow.default_window_days,
      ).toISOString();

      const subResult = await tx.query<UserSubscriptionRow>(
        `INSERT INTO user_subscriptions (user_id, shared_source_id, status, expires_at)
         VALUES ($1, $2, 'active', $3::timestamptz)
         ON CONFLICT (user_id, shared_source_id)
         DO UPDATE SET
           status = 'active',
           expires_at = GREATEST(user_subscriptions.expires_at, EXCLUDED.expires_at),
           updated_at = NOW()
         RETURNING id, user_id, shared_source_id, status, expires_at, created_at, updated_at`,
        [validated.userId, upsertedSource.source.id, expiresAtIso],
      );
      const subRow = subResult.rows[0];
      if (!subRow) {
        throw new RepositoryError(
          "INTERNAL_ERROR",
          "Failed to create or update user subscription.",
        );
      }

      await this.finishBinding(tx, validated.contextWatchToken);
      return {
        sharedSource: upsertedSource.source,
        subscription: mapUserSubscription(subRow),
        reusedSharedSource: !upsertedSource.isNew,
      };
    });
  }

  public async mutateUserSubscription(input: {
    readonly id: string;
    readonly userId: string;
    readonly action: SubscriptionAction;
    readonly monitorState?: "active" | "paused";
  }): Promise<UserSubscriptionWithSourceRecord | null> {
    const { id, userId, action } = input;
    return this.db.withTransaction(async (tx) => {
      const activating = action === "resume" || action === "renew";
      const settings = await tx.query<{
        default_window_days: number;
        kill_switch_active: boolean;
      }>(
        "SELECT default_window_days,kill_switch_active FROM instance_settings WHERE id=1 FOR SHARE",
      );
      const row = settings.rows[0];
      if (!row)
        throw new RepositoryError(
          "INTERNAL_ERROR",
          "Instance settings unavailable.",
        );
      if (
        activating &&
        (row.kill_switch_active || this.limits?.killSwitchActive)
      ) {
        throw new RepositoryError("KILL_SWITCH_ACTIVE", "Monitoring paused.");
      }
      if (activating) {
        const { rows } = await tx.query<{ canonical_url: string }>(
          "SELECT s.canonical_url FROM shared_sources s JOIN user_subscriptions us ON us.shared_source_id=s.id WHERE us.id=$1 AND us.user_id=$2",
          [id, userId],
        );
        if (!rows[0]) return null;
        await this.assertUserCapacity(userId, [rows[0].canonical_url], tx);
      }
      let expiresAt: string | null = null;
      if (action === "renew") {
        const current = await tx.query<{ expires_at: Date; now: Date }>(
          "SELECT expires_at,NOW() AS now FROM user_subscriptions WHERE id=$1 AND user_id=$2 FOR UPDATE",
          [id, userId],
        );
        const term = current.rows[0];
        if (!term) return null;
        expiresAt = renewalDate(
          term.expires_at.toISOString(),
          row.default_window_days,
          term.now,
        ).toISOString();
      }
      const updated = await tx.query<{ shared_source_id: string }>(
        `UPDATE user_subscriptions SET
           status=CASE $3::text WHEN 'cancel' THEN 'cancelled' WHEN 'pause' THEN 'paused' ELSE 'active' END,
           expires_at=COALESCE($4::timestamptz,expires_at),
           updated_at=NOW()
         WHERE id=$1 AND user_id=$2 AND status<>'cancelled'
           AND EXISTS(SELECT 1 FROM users WHERE id=$2 AND status='active')
           AND ($3 IN ('cancel','renew') OR (expires_at>NOW() AND status IN ('active','expiring','paused')))
         RETURNING shared_source_id`,
        [id, userId, action, expiresAt],
      );
      const subscription = updated.rows[0];
      if (!subscription)
        throw new RepositoryError(
          "INVALID_INPUT",
          "Subscription is unavailable or expired.",
        );
      if (input.monitorState)
        await this.setContextMonitorState(
          subscription.shared_source_id,
          input.monitorState,
          tx,
        );
      if (!activating) {
        await tx.query(
          "UPDATE change_recipients SET state='skipped' WHERE subscription_id=$1 AND state='pending'",
          [id],
        );
      }
      const result = await tx.query<UserSubscriptionWithSourceRow>(
        `SELECT ${WATCH_COLUMNS}
         FROM user_subscriptions us JOIN shared_sources ss ON ss.id=us.shared_source_id
         WHERE us.id=$1 AND us.user_id=$2`,
        [id, userId],
      );
      const saved = result.rows[0];
      if (!saved || (activating && saved.source_status !== "active")) {
        throw new RepositoryError(
          "INTERNAL_ERROR",
          "Subscription state could not be confirmed.",
        );
      }
      return mapUserSubscriptionWithSource(saved);
    });
  }

  public async listUserSubscriptions(
    userId: string,
  ): Promise<readonly UserSubscriptionWithSourceRecord[]> {
    const id = parseOrThrow(z.string().trim().min(1), userId);
    const result = await this.db.query<UserSubscriptionWithSourceRow>(
      `SELECT ${WATCH_COLUMNS}
       FROM user_subscriptions us
       INNER JOIN shared_sources ss ON ss.id = us.shared_source_id
       WHERE us.user_id = $1
         AND EXISTS(SELECT 1 FROM users WHERE id=$1 AND status='active')
         AND us.status <> 'cancelled'
       ORDER BY us.created_at DESC`,
      [id],
    );
    return result.rows.map(mapUserSubscriptionWithSource);
  }

  public async expirePastDueSubscriptions(
    nowIso: string,
  ): Promise<readonly UserSubscriptionRecord[]> {
    const validatedNow = parseOrThrow(IsoTimestampSchema, nowIso);
    const result = await this.db.query<UserSubscriptionRow>(
      `UPDATE user_subscriptions
       SET status = 'expired',
           updated_at = $1::timestamptz
       WHERE status IN ('active', 'expiring','paused')
         AND expires_at <= $1::timestamptz
       RETURNING id, user_id, shared_source_id, status, expires_at, created_at, updated_at`,
      [validatedNow],
    );
    return result.rows.map(mapUserSubscription);
  }

  // -------------------------------------------------------------------------
  // Snapshots, Detected Changes & Webhook Deliveries
  // -------------------------------------------------------------------------

  public async recordObservation(
    sourceId: string,
    current: DocumentCaptureRecord,
    change?: { previous: DocumentCaptureRecord; diff: DeterministicDiffResult },
  ): Promise<void> {
    await this.db.withTransaction(async (tx) => {
      const { rows } = await tx.query<{ last_baseline_hash: string | null }>(
        "SELECT last_baseline_hash FROM shared_sources WHERE id=$1 FOR UPDATE",
        [sourceId],
      );
      if (
        !rows[0] ||
        rows[0].last_baseline_hash !== (change?.previous.contentHash ?? null)
      ) {
        throw new RepositoryError(
          "INTERNAL_ERROR",
          "The monitoring baseline changed during capture.",
        );
      }
      const save = async (record: DocumentCaptureRecord) => {
        if (
          record.quality !== "complete_capture" ||
          record.extractionConfig.httpStatus !== 200
        ) {
          throw new RepositoryError(
            "INVALID_INPUT",
            "A complete capture is required.",
          );
        }
        const saved = await this.recordSnapshot(
          {
            sharedSourceId: sourceId,
            capturedAtIso: record.capturedAtIso,
            provenance: record.provenance,
            quality: record.quality,
            httpStatus: record.extractionConfig.httpStatus,
            javascriptRendered: record.extractionConfig.javascriptRendered,
            browserActionsUsed: record.extractionConfig.browserActionsUsed,
            contentHash: record.contentHash,
            normalizedText: record.normalizedText,
            diagnostics: { observations: record.diagnostics },
          },
          tx,
        );
        return saved.id;
      };
      let oldSnapshotId: string | undefined;
      if (change) {
        // Older releases kept only the last text. Archive that version lazily.
        const old = await tx.query<{ id: string }>(
          `SELECT id FROM document_snapshots
           WHERE shared_source_id=$1 AND content_hash=$2 ORDER BY captured_at DESC, id DESC LIMIT 1`,
          [sourceId, change.previous.contentHash],
        );
        oldSnapshotId = old.rows[0]?.id ?? (await save(change.previous));
      }
      const newSnapshotId = await save(current);
      if (change && oldSnapshotId) {
        const detected = await this.recordDetectedChange(
          {
            sharedSourceId: sourceId,
            oldSnapshotId,
            newSnapshotId,
            addedCount: change.diff.addedCount,
            removedCount: change.diff.removedCount,
            diff: change.diff,
            detectedAtIso: current.capturedAtIso,
          },
          tx,
        );
        await this.changes.enqueue(tx, detected.id, sourceId, change.diff);
      }
      await this.updateSharedSourceBaseline(
        {
          sharedSourceId: sourceId,
          checkedAtIso: current.capturedAtIso,
          quality: current.quality,
          contentHash: current.contentHash,
          normalizedText: current.normalizedText,
        },
        tx,
      );
    });
  }

  public async recordSnapshot(
    input: RecordSnapshotInput,
    client: DbQueryClient = this.db,
  ): Promise<DocumentSnapshotRecord> {
    const validated = parseOrThrow(RecordSnapshotSchema, input);
    const capturedAtIso = validated.capturedAtIso ?? new Date().toISOString();

    const result = await client.query<DocumentSnapshotRow>(
      `INSERT INTO document_snapshots (
         shared_source_id,
         captured_at,
         provenance,
         quality,
         http_status,
         javascript_rendered,
         browser_actions_used,
         content_hash,
         normalized_text,
         diagnostics_json
       )
       VALUES ($1, $2::timestamptz, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       RETURNING id, shared_source_id, captured_at, provenance, quality, http_status,
                 javascript_rendered, browser_actions_used, content_hash,
                 normalized_text, diagnostics_json`,
      [
        validated.sharedSourceId,
        capturedAtIso,
        validated.provenance,
        validated.quality,
        validated.httpStatus,
        validated.javascriptRendered,
        validated.browserActionsUsed,
        validated.contentHash,
        validated.normalizedText,
        JSON.stringify(validated.diagnostics),
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError("INTERNAL_ERROR", "Failed to record snapshot.");
    }
    return mapDocumentSnapshot(row);
  }

  public async recordDetectedChange(
    input: RecordDetectedChangeInput,
    client: DbQueryClient = this.db,
  ): Promise<DetectedChangeRecord> {
    const validated = parseOrThrow(RecordDetectedChangeSchema, input);
    const detectedAtIso = validated.detectedAtIso ?? new Date().toISOString();

    const result = await client.query<DetectedChangeRow>(
      `INSERT INTO detected_changes (
         shared_source_id,
         old_snapshot_id,
         new_snapshot_id,
         added_count,
         removed_count,
         diff_json,
         ai_status,
         ai_model,
         ai_summary,
         ai_citations_json,
         detected_at
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10::jsonb, $11::timestamptz)
       ON CONFLICT (shared_source_id, old_snapshot_id, new_snapshot_id)
       DO UPDATE SET
         ai_status = EXCLUDED.ai_status,
         ai_model = COALESCE(EXCLUDED.ai_model, detected_changes.ai_model),
         ai_summary = COALESCE(EXCLUDED.ai_summary, detected_changes.ai_summary),
         ai_citations_json = COALESCE(EXCLUDED.ai_citations_json, detected_changes.ai_citations_json)
       RETURNING id, shared_source_id, old_snapshot_id, new_snapshot_id,
                 added_count, removed_count, diff_json, ai_status,
                 ai_model, ai_summary, ai_citations_json, detected_at`,
      [
        validated.sharedSourceId,
        validated.oldSnapshotId,
        validated.newSnapshotId,
        validated.addedCount,
        validated.removedCount,
        JSON.stringify(validated.diff),
        validated.aiStatus,
        validated.aiModel,
        validated.aiSummary,
        validated.aiCitations === null
          ? null
          : JSON.stringify(validated.aiCitations),
        detectedAtIso,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError(
        "INTERNAL_ERROR",
        "Failed to record detected change.",
      );
    }
    return mapDetectedChange(row);
  }

  public async markWebhookDelivery(
    deliveryId: string,
    eventType: string,
  ): Promise<{
    readonly inserted: boolean;
    readonly delivery: WebhookDeliveryRecord | null;
  }> {
    const validDeliveryId = parseOrThrow(z.string().trim().min(1), deliveryId);
    const validEventType = parseOrThrow(z.string().trim().min(1), eventType);

    const result = await this.db.query<WebhookDeliveryRow>(
      `INSERT INTO webhook_deliveries (delivery_id, event_type, status)
       VALUES ($1, $2, 'received')
       ON CONFLICT (delivery_id) DO NOTHING
       RETURNING delivery_id, received_at, event_type, status`,
      [validDeliveryId, validEventType],
    );
    const row = result.rows[0];
    if (!row) {
      return { inserted: false, delivery: null };
    }
    return {
      inserted: true,
      delivery: mapWebhookDelivery(row),
    };
  }

  // -------------------------------------------------------------------------
  // Auth Tokens
  // -------------------------------------------------------------------------

  public async storeAuthToken(
    input: StoreAuthTokenInput,
  ): Promise<AuthTokenRecord> {
    const validated = parseOrThrow(StoreAuthTokenSchema, input);
    const result = await this.db.query<AuthTokenRow>(
      `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
       VALUES ($1, $2, $3, $4::timestamptz)
       RETURNING id, user_id, purpose, token_hash, expires_at, consumed_at, created_at`,
      [
        validated.userId,
        validated.purpose,
        validated.tokenHash,
        validated.expiresAtIso,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError(
        "INTERNAL_ERROR",
        "Failed to store auth token.",
      );
    }
    return mapAuthToken(row);
  }

  public async consumeAuthToken(
    tokenHash: string,
    purpose: AuthTokenPurpose,
    nowIso: string,
    expectedUserId?: string,
  ): Promise<AuthTokenRecord | null> {
    const validHash = parseOrThrow(z.string().trim().min(16), tokenHash);
    const validPurpose = parseOrThrow(
      z.enum(["verify_email", "reset_password", "unsubscribe"]),
      purpose,
    );
    const validNow = parseOrThrow(IsoTimestampSchema, nowIso);
    const validUserId = expectedUserId
      ? parseOrThrow(z.string().trim().min(1), expectedUserId)
      : undefined;
    const userConstraint = validUserId ? "AND user_id = $4" : "";

    const result = await this.db.query<AuthTokenRow>(
      `UPDATE auth_tokens
       SET consumed_at = $3::timestamptz
       WHERE token_hash = $1
         AND purpose = $2
         AND consumed_at IS NULL
         AND expires_at > $3::timestamptz
         ${userConstraint}
       RETURNING id, user_id, purpose, token_hash, expires_at, consumed_at, created_at`,
      validUserId
        ? [validHash, validPurpose, validNow, validUserId]
        : [validHash, validPurpose, validNow],
    );
    const row = result.rows[0];
    return row ? mapAuthToken(row) : null;
  }

  public async resetPasswordWithAuthToken(
    tokenHash: string,
    passwordHash: string,
    nowIso: string,
  ): Promise<UserRecord | null> {
    const validHash = parseOrThrow(z.string().trim().min(16), tokenHash);
    const validPasswordHash = parseOrThrow(z.string().min(1), passwordHash);
    const validNow = parseOrThrow(IsoTimestampSchema, nowIso);

    return this.db.withTransaction(async (tx) => {
      // Take the same account lock as enqueue before touching any of its links.
      // Two distinct links can arrive concurrently, including from different devices.
      const owner = await tx.query<{ id: string }>(
        `SELECT u.id FROM users u JOIN auth_tokens t ON t.user_id=u.id
         WHERE t.token_hash=$1 AND t.purpose='reset_password'
           AND t.consumed_at IS NULL AND t.expires_at>$2::timestamptz
           AND u.status='active' AND u.role='user' FOR UPDATE OF u`,
        [validHash, validNow],
      );
      if (!owner.rows[0]) return null;
      const tokenResult = await tx.query<{ user_id: string }>(
        `UPDATE auth_tokens
         SET consumed_at = $2::timestamptz, delivery_after=NULL
         WHERE token_hash = $1
           AND purpose = 'reset_password'
           AND user_id = $3
           AND consumed_at IS NULL
           AND expires_at > $2::timestamptz
         RETURNING user_id`,
        [validHash, validNow, owner.rows[0].id],
      );
      const token = tokenResult.rows[0];
      if (!token) return null;

      // Recovery proves access to the mailbox, not ownership of a provisional
      // third-party Google identity. Preserve only links already confirmed.
      const userResult = await tx.query<UserRow>(
        `UPDATE users
         SET password_hash = $2, password_changed_at = NOW(),
             google_user_id = CASE WHEN email_verified AND email_verified_at IS NOT NULL THEN google_user_id END,
             google_picture_url = CASE WHEN email_verified AND email_verified_at IS NOT NULL THEN google_picture_url END,
             email_verified = TRUE,
             email_verified_at = COALESCE(email_verified_at, $3::timestamptz),
             updated_at = NOW()
         WHERE id = $1 AND status='active' AND role='user'
         RETURNING ${USER_SELECT_COLUMNS}`,
        [token.user_id, validPasswordHash, validNow],
      );
      const user = userResult.rows[0];
      if (!user) {
        throw new RepositoryError(
          "NOT_FOUND",
          "User associated with the reset token no longer exists.",
        );
      }
      // Discard unused credentials outright so a delayed request with an
      // earlier clock cannot redeem a superseded token. Keep the receipt above.
      await tx.query(
        `DELETE FROM auth_tokens WHERE user_id=$1
           AND purpose='verify_email' AND consumed_at IS NULL`,
        [user.id],
      );
      await this.revokePasswordAccess(tx, user.id);
      return mapUser(user);
    });
  }

  // -------------------------------------------------------------------------
  // OAuth Connections
  // -------------------------------------------------------------------------

  public async upsertOAuthConnection(
    input: UpsertOAuthConnectionInput,
  ): Promise<OAuthConnectionRecord> {
    const validated = parseOrThrow(UpsertOAuthConnectionSchema, input);
    const result = await this.db.query<OAuthConnectionRow>(
      `INSERT INTO oauth_connections (
         user_id,
         provider,
         external_user_id,
         organization_id,
         access_token,
         refresh_token,
         scopes,
         expires_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz)
       ON CONFLICT (provider, external_user_id)
       DO UPDATE SET
         user_id = EXCLUDED.user_id,
         organization_id = COALESCE(EXCLUDED.organization_id, oauth_connections.organization_id),
         access_token = EXCLUDED.access_token,
         refresh_token = COALESCE(EXCLUDED.refresh_token, oauth_connections.refresh_token),
         scopes = EXCLUDED.scopes,
         expires_at = EXCLUDED.expires_at,
         updated_at = NOW()
       RETURNING id, user_id, provider, external_user_id, organization_id,
                 access_token, refresh_token, scopes, expires_at, updated_at`,
      [
        validated.userId,
        validated.provider,
        validated.externalUserId,
        validated.organizationId,
        validated.accessToken,
        validated.refreshToken,
        validated.scopes,
        validated.expiresAtIso,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError(
        "INTERNAL_ERROR",
        "Failed to upsert OAuth connection.",
      );
    }
    return mapOAuthConnection(row);
  }

  // -------------------------------------------------------------------------
  // Internal Helpers
  // -------------------------------------------------------------------------

  private async upsertSharedSourceWithClient(
    client: DbQueryClient,
    params: {
      readonly companyName: string;
      readonly domain: string;
      readonly logoUrl: string;
      readonly invertInDark: boolean;
      readonly documentTitle: string;
      readonly category: DocumentCategory;
      readonly canonicalUrl: string;
      readonly contextMonitorId: string | null;
      readonly useContextChanges?: boolean;
      readonly contextWatchToken: string | null;
      readonly contextWebhookSecretEncrypted: string | null;
      readonly status: "active" | "paused";
      readonly checkFrequency: "daily" | "weekly";
    },
  ): Promise<{ readonly source: SharedSourceRecord; readonly isNew: boolean }> {
    const result = await client.query<SharedSourceRow>(
      `INSERT INTO shared_sources (
         company_name,
         domain,
         logo_url,
         invert_in_dark,
         document_title,
         category,
         canonical_url,
         context_monitor_id,
         context_watch_token,
         context_webhook_secret_encrypted,
         context_monitor_state,
         status,
         check_frequency,
         uses_context_changes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (canonical_url)
       DO UPDATE SET
         uses_context_changes = shared_sources.uses_context_changes OR EXCLUDED.uses_context_changes,
         context_monitor_id = COALESCE(EXCLUDED.context_monitor_id, shared_sources.context_monitor_id),
         context_watch_token = COALESCE(EXCLUDED.context_watch_token, shared_sources.context_watch_token),
         context_webhook_secret_encrypted = COALESCE(
           EXCLUDED.context_webhook_secret_encrypted,
           shared_sources.context_webhook_secret_encrypted
         ),
         context_monitor_state = CASE
           WHEN EXCLUDED.context_monitor_id IS NOT NULL THEN 'active'
           ELSE shared_sources.context_monitor_state
         END,
         status = CASE WHEN EXCLUDED.context_monitor_id IS NOT NULL THEN 'active' ELSE shared_sources.status END,
         updated_at = NOW()
       WHERE NOT shared_sources.paused_by_admin
       RETURNING ${SHARED_SOURCE_SELECT_COLUMNS}, (xmax = 0) AS is_new`,
      [
        params.companyName,
        params.domain,
        params.logoUrl,
        params.invertInDark,
        params.documentTitle,
        params.category,
        params.canonicalUrl,
        params.contextMonitorId,
        params.contextWatchToken,
        params.contextWebhookSecretEncrypted,
        params.contextMonitorId === null ? "not_configured" : "active",
        params.status,
        params.checkFrequency,
        params.useContextChanges ?? false,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError(
        "INTERNAL_ERROR",
        "Failed to upsert shared source.",
      );
    }
    return {
      source: mapSharedSource(row),
      isNew: row.is_new ?? false,
    };
  }

  async reserveReadingModelCall(dailyCap: number): Promise<boolean> {
    if (!Number.isSafeInteger(dailyCap) || dailyCap <= 0) return false;
    const result = await this.db.query(
      `INSERT INTO reading_model_budget (utc_day, reserved)
       VALUES ((now() AT TIME ZONE 'UTC')::date, 1)
       ON CONFLICT (utc_day) DO UPDATE SET reserved = reading_model_budget.reserved + 1
       WHERE reading_model_budget.reserved < $1
       RETURNING reserved`,
      [dailyCap],
    );
    return result.rowCount === 1;
  }

  async recordReadingVisit(): Promise<void> {
    await this.db.query(`INSERT INTO reading_visits (visits) VALUES (1)
       ON CONFLICT (singleton) DO UPDATE SET visits = reading_visits.visits + 1`);
  }

  recordAiUsage(input: AiUsage): Promise<void> {
    return writeAiUsage(this.db, input);
  }

  rankReadingVectors(
    socket: string,
    query: string,
    passages: readonly string[],
  ) {
    return rankReadingVectors(this.db, socket, query, passages);
  }
  searchPublicPolicies(url: string, terms: string, now: Date) {
    return searchPublicPolicies(this.db, url, terms, now);
  }

  latestPublicPolicy(url: string, now: Date) {
    return latestPublicPolicy(this.db, url, now);
  }

  async recordReadingFeedback(id: string, readerHash: string, useful: boolean) {
    await this.db.query(
      `INSERT INTO reading_feedback(reading_id,reader_hash,useful)
 VALUES ($1,$2,$3) ON CONFLICT (reading_id) DO NOTHING`,
      [id, readerHash, useful],
    );
  }
  companyPages(domain: string, urls: readonly string[]) {
    return loadCompanyPages(this.db, domain, urls);
  }
  async archiveReadingPages(input: Pick<ReadingUsage, "pages" | "createdAt">) {
    return this.db.withTransaction((tx) => archiveReadingPages(tx, input));
  }
  async recordReadingUsage(
    input: ReadingUsage,
    archived = false,
  ): Promise<void> {
    await this.db.withTransaction((tx) =>
      writeReadingUsage(tx, input, archived),
    );
  }

  async reserveReadingSubjects(
    subjects: readonly [string, string],
  ): Promise<boolean> {
    try {
      return await this.db.withTransaction(async (tx) => {
        // FOR UPDATE alone cannot lock a first visit, when no counter exists.
        // Lock both subjects in a consistent order before reading either one.
        await tx.query(
          `SELECT pg_advisory_xact_lock(lock_id) FROM (
            SELECT DISTINCT hashtextextended('reading:' || name, 0) AS lock_id
            FROM unnest($1::text[]) AS subjects(name) ORDER BY lock_id
          ) AS locks`,
          [subjects],
        );
        const current = await tx.query<{ used: number }>(
          "SELECT used FROM reading_allowances WHERE subject_hash = ANY($1::text[])",
          [subjects],
        );
        if (current.rows.some((row) => row.used >= READING_LIMIT)) return false;
        await tx.query(
          `INSERT INTO reading_allowances (subject_hash, used)
           SELECT name, 1 FROM unnest($1::text[]) AS subjects(name)
           ON CONFLICT (subject_hash) DO UPDATE
           SET used = reading_allowances.used + 1, updated_at = NOW()`,
          [subjects],
        );
        return true;
      });
    } catch {
      console.error("Reading allowance could not be reserved.");
      return false;
    }
  }

  async listSavedAnswers(userId: string) {
    const result = await this.db.query<{
      id: string;
      created_at: Date;
      title: string;
    }>(
      `SELECT id,created_at,findings_json->>'title' AS title FROM personal_readings
 WHERE owner_user_id=$1 AND findings_json->>'format'='answer-v1' ORDER BY created_at DESC`,
      [userId],
    );
    return result.rows.map((r) => ({
      id: r.id,
      title: r.title,
      createdAt: r.created_at.toISOString(),
    }));
  }
  async removeSavedAnswer(userId: string, id: string) {
    await this.db.query(
      "DELETE FROM personal_readings WHERE owner_user_id=$1 AND id=$2 AND findings_json->>'format'='answer-v1'",
      [userId, id],
    );
  }
  async savePersonalReading(input: {
    id: string;
    ownerUserId: string;
    createdAt: string;
    pagesJson: string;
    findingsJson: string;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO personal_readings (id, owner_user_id, created_at, pages_json, findings_json)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb) ON CONFLICT (id) DO NOTHING`,
      [
        input.id,
        input.ownerUserId,
        input.createdAt,
        input.pagesJson,
        input.findingsJson,
      ],
    );
  }

  async exportSavedAnswers(userId: string) {
    const result = await this.db.query<{
      id: string;
      created_at: Date;
      pages_json: unknown;
      findings_json: unknown;
    }>(
      `SELECT id, created_at, pages_json, findings_json FROM personal_readings
       WHERE owner_user_id=$1 AND findings_json->>'format'='answer-v1' ORDER BY created_at DESC`,
      [userId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      createdAt: row.created_at.toISOString(),
      pagesJson: row.pages_json,
      findingsJson: row.findings_json,
    }));
  }

  async loadPersonalReading(
    ownerUserId: string,
    id: string,
  ): Promise<{
    id: string;
    createdAt: string;
    pagesJson: unknown;
    findingsJson: unknown;
  } | null> {
    const result = await this.db.query<{
      id: string;
      created_at: Date;
      pages_json: unknown;
      findings_json: unknown;
    }>(
      `SELECT id, created_at, pages_json, findings_json
         FROM personal_readings
        WHERE owner_user_id = $1 AND id = $2`,
      [ownerUserId, id],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      createdAt: row.created_at.toISOString(),
      pagesJson: row.pages_json,
      findingsJson: row.findings_json,
    };
  }

  async insertClauseFeedback(input: {
    locale: "en" | "fr";
    companySlug: string;
    questionId: string | null;
    message: string;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO clause_feedback (id, locale, company_slug, question_id, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        randomUUID(),
        input.locale,
        input.companySlug,
        input.questionId,
        input.message,
      ],
    );
  }
}
