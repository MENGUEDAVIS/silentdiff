import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { DocumentCategory } from "@/domain/discovery";
import { validateAndNormalizePublicUrl } from "@/domain/url";
import type { DbPool, DbQueryClient } from "@/db/pool";

export type RepositoryErrorCode =
  | "INVALID_INPUT"
  | "KILL_SWITCH_ACTIVE"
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

export type UserSubscriptionStatus =
  | "active"
  | "expiring"
  | "paused"
  | "expired"
  | "cancelled";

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

export type AuthTokenPurpose = "verify_email" | "reset_password" | "unsubscribe";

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

export const UpdateInstanceSettingsSchema = z.object({
  monthlyCreditCap: z.number().int().min(0).optional(),
  maxActiveMonitors: z.number().int().min(1).optional(),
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
  emailAlertsEnabled: z.boolean().default(true),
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
  userId: z.string().trim().min(1),
  companyName: z.string().trim().min(1).max(200),
  domain: z.string().trim().max(255).default(""),
  logoUrl: z.string().trim().min(1).default("/logo.png"),
  invertInDark: z.boolean().default(false),
  documentTitle: z.string().trim().min(1).max(255),
  category: DocumentCategorySchema.default("pricing"),
  sourceUrl: z.string().trim().min(1),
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
  aiStatus: z.enum(["disabled", "pending", "completed", "failed"]).default("disabled"),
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

export class PostgresRepository {
  private readonly db: DbPool;

  constructor(db: DbPool) {
    this.db = db;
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
    return mapInstanceSettings(row);
  }

  public async updateInstanceSettings(
    patch: UpdateInstanceSettingsInput,
  ): Promise<InstanceSettingsRecord> {
    const validated = parseOrThrow(UpdateInstanceSettingsSchema, patch);
    const result = await this.db.query<InstanceSettingsRow>(
      `UPDATE instance_settings
       SET monthly_credit_cap = COALESCE($1, monthly_credit_cap),
           max_active_monitors = COALESCE($2, max_active_monitors),
           default_window_days = COALESCE($3, default_window_days),
           allow_public_signups = COALESCE($4, allow_public_signups),
           kill_switch_active = COALESCE($5, kill_switch_active),
           updated_at = NOW()
       WHERE id = 1
       RETURNING id, monthly_credit_cap, max_active_monitors, default_window_days,
                 allow_public_signups, kill_switch_active, updated_at`,
      [
        validated.monthlyCreditCap ?? null,
        validated.maxActiveMonitors ?? null,
        validated.defaultWindowDays ?? null,
        validated.allowPublicSignups ?? null,
        validated.killSwitchActive ?? null,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError(
        "NOT_FOUND",
        "Singleton instance_settings row (id = 1) not found.",
      );
    }
    return mapInstanceSettings(row);
  }

  // -------------------------------------------------------------------------
  // Admins (strictly separate admins table)
  // -------------------------------------------------------------------------

  public async findAdminByEmail(email: string): Promise<AdminRecord | null> {
    const normalized = parseOrThrow(z.string().trim().email(), email).toLowerCase();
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
      throw new RepositoryError("INTERNAL_ERROR", "Failed to create admin account.");
    }
    return mapAdmin(row);
  }

  public async updateAdminProfile(
    input: UpdateAdminProfileInput,
  ): Promise<AdminRecord | null> {
    const validated = parseOrThrow(UpdateAdminProfileSchema, input);
    const result = await this.db.query<AdminRow>(
      `UPDATE admins
       SET display_name = COALESCE($2, display_name),
           password_hash = COALESCE($3, password_hash),
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, email, display_name, password_hash, created_at, updated_at`,
      [validated.adminId, validated.displayName ?? null, validated.passwordHash ?? null],
    );
    const row = result.rows[0];
    return row ? mapAdmin(row) : null;
  }

  // -------------------------------------------------------------------------
  // Users
  // -------------------------------------------------------------------------

  public async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = parseOrThrow(z.string().trim().email(), email).toLowerCase();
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
      throw new RepositoryError("INTERNAL_ERROR", "Failed to create user account.");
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
       WHERE id = $1
       RETURNING ${USER_SELECT_COLUMNS}`,
      [id, validNow],
    );
    const row = result.rows[0];
    return row ? mapUser(row) : null;
  }

  public async updateUserProfile(
    input: UpdateUserProfileInput,
  ): Promise<UserRecord | null> {
    const validated = parseOrThrow(UpdateUserProfileSchema, input);
    const result = await this.db.query<UserRow>(
      `UPDATE users
       SET display_name = COALESCE($2, display_name),
           alert_language = COALESCE($3, alert_language),
           email_alerts_enabled = COALESCE($4, email_alerts_enabled),
           password_hash = COALESCE($5, password_hash),
           updated_at = NOW()
       WHERE id = $1
       RETURNING ${USER_SELECT_COLUMNS}`,
      [
        validated.userId,
        validated.displayName ?? null,
        validated.alertLanguage ?? null,
        validated.emailAlertsEnabled ?? null,
        validated.passwordHash ?? null,
      ],
    );
    const row = result.rows[0];
    return row ? mapUser(row) : null;
  }

  // -------------------------------------------------------------------------
  // Shared Sources
  // -------------------------------------------------------------------------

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
      status: validated.status,
      checkFrequency: validated.checkFrequency,
    }).then((res) => res.source);
  }

  public async listSharedSources(): Promise<readonly SharedSourceRecord[]> {
    const result = await this.db.query<SharedSourceRow>(
      `SELECT ${SHARED_SOURCE_SELECT_COLUMNS}
       FROM shared_sources
       ORDER BY created_at DESC`,
    );
    return result.rows.map(mapSharedSource);
  }

  public async updateSharedSourceBaseline(
    input: UpdateSharedSourceBaselineInput,
  ): Promise<SharedSourceRecord | null> {
    const validated = parseOrThrow(UpdateSharedSourceBaselineSchema, input);
    const result = await this.db.query<SharedSourceRow>(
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

  // -------------------------------------------------------------------------
  // User Subscriptions (transactional shared-source deduplication)
  // -------------------------------------------------------------------------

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
      if (settingsRow.kill_switch_active) {
        throw new RepositoryError(
          "KILL_SWITCH_ACTIVE",
          "Global kill switch is active. New subscriptions are temporarily paused.",
        );
      }

      const upsertedSource = await this.upsertSharedSourceWithClient(tx, {
        companyName: validated.companyName,
        domain: effectiveDomain,
        logoUrl: validated.logoUrl,
        invertInDark: validated.invertInDark,
        documentTitle: validated.documentTitle,
        category: validated.category,
        canonicalUrl: normalizedUrl.canonicalUrl,
        contextMonitorId: null,
        status: "active",
        checkFrequency: "daily",
      });

      const expiresAtIso = new Date(
        nowDate.getTime() + settingsRow.default_window_days * 24 * 60 * 60 * 1000,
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

      return {
        sharedSource: upsertedSource.source,
        subscription: mapUserSubscription(subRow),
        reusedSharedSource: !upsertedSource.isNew,
      };
    });
  }

  public async listUserSubscriptions(
    userId: string,
  ): Promise<readonly UserSubscriptionWithSourceRecord[]> {
    const id = parseOrThrow(z.string().trim().min(1), userId);
    const result = await this.db.query<UserSubscriptionWithSourceRow>(
      `SELECT
         us.id,
         us.user_id,
         us.shared_source_id,
         us.status,
         us.expires_at,
         us.created_at,
         us.updated_at,
         ss.company_name,
         ss.domain,
         ss.logo_url,
         ss.invert_in_dark,
         ss.document_title,
         ss.category,
         ss.canonical_url,
         ss.status AS source_status,
         ss.last_checked_at
       FROM user_subscriptions us
       INNER JOIN shared_sources ss ON ss.id = us.shared_source_id
       WHERE us.user_id = $1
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
       WHERE status IN ('active', 'expiring')
         AND expires_at <= $1::timestamptz
       RETURNING id, user_id, shared_source_id, status, expires_at, created_at, updated_at`,
      [validatedNow],
    );
    return result.rows.map(mapUserSubscription);
  }

  // -------------------------------------------------------------------------
  // Snapshots, Detected Changes & Webhook Deliveries
  // -------------------------------------------------------------------------

  public async recordSnapshot(
    input: RecordSnapshotInput,
  ): Promise<DocumentSnapshotRecord> {
    const validated = parseOrThrow(RecordSnapshotSchema, input);
    const capturedAtIso = validated.capturedAtIso ?? new Date().toISOString();

    const result = await this.db.query<DocumentSnapshotRow>(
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
  ): Promise<DetectedChangeRecord> {
    const validated = parseOrThrow(RecordDetectedChangeSchema, input);
    const detectedAtIso = validated.detectedAtIso ?? new Date().toISOString();

    const result = await this.db.query<DetectedChangeRow>(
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
        validated.aiCitations === null ? null : JSON.stringify(validated.aiCitations),
        detectedAtIso,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError("INTERNAL_ERROR", "Failed to record detected change.");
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
      throw new RepositoryError("INTERNAL_ERROR", "Failed to store auth token.");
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
      const tokenResult = await tx.query<{ user_id: string }>(
        `UPDATE auth_tokens
         SET consumed_at = $2::timestamptz
         WHERE token_hash = $1
           AND purpose = 'reset_password'
           AND consumed_at IS NULL
           AND expires_at > $2::timestamptz
         RETURNING user_id`,
        [validHash, validNow],
      );
      const token = tokenResult.rows[0];
      if (!token) return null;

      const userResult = await tx.query<UserRow>(
        `UPDATE users
         SET password_hash = $2,
             updated_at = NOW()
         WHERE id = $1
         RETURNING ${USER_SELECT_COLUMNS}`,
        [token.user_id, validPasswordHash],
      );
      const user = userResult.rows[0];
      if (!user) {
        throw new RepositoryError(
          "NOT_FOUND",
          "User associated with the reset token no longer exists.",
        );
      }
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
      throw new RepositoryError("INTERNAL_ERROR", "Failed to upsert OAuth connection.");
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
         status,
         check_frequency
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (canonical_url)
       DO UPDATE SET
         context_monitor_id = COALESCE(EXCLUDED.context_monitor_id, shared_sources.context_monitor_id),
         updated_at = NOW()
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
        params.status,
        params.checkFrequency,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw new RepositoryError("INTERNAL_ERROR", "Failed to upsert shared source.");
    }
    return {
      source: mapSharedSource(row),
      isNew: row.is_new ?? false,
    };
  }
}
