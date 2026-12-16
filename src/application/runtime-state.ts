import {
  computeExpiryUtc,
  renewalDate,
  type SubscriptionAction,
} from "@/domain/subscription";
import { loadConfig } from "@/config";
import { hashPassword, verifyPassword } from "@/application/passwords";
import {
  PUBLIC_CATALOGUE_COMPANIES,
  type PublicCatalogueCompany,
} from "@/data/catalogue";
import type { DocumentCategory } from "@/domain/discovery";
import { validateAndNormalizePublicUrl } from "@/domain/url";

export interface RuntimeAdminSettings {
  monthlyCreditCap: number;
  maxActiveMonitors: number;
  defaultWindowDays: number;
  allowPublicSignups: boolean;
  killSwitchActive: boolean;
}

export interface AdminAccountRecord {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  createdAt: string;
}

export interface UserAccountRecord {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  alertLanguage: "en" | "fr";
  emailAlertsEnabled: boolean;
  emailVerifiedAt?: string | null;
  createdAt: string;
}

export interface SharedMonitoredSource {
  pausedByAdmin?: boolean;
  listedByAdmin?: boolean;
  monitorState?:
    "active" | "paused" | "not_configured" | "failed" | "scheduled";
  contextSignal?: "new" | "unchanged" | "changed" | null;
  contextCheckedAt?: string | null;
  contextAdded?: number | null;
  contextRemoved?: number | null;
  id: string;
  companyName: string;
  domain: string;
  logoUrl: string;
  invertInDark: boolean;
  documentTitle: string;
  category: DocumentCategory;
  sourceUrl: string;
  subscriberCount: number;
  status: "active" | "paused";
  checkFrequency: "daily" | "weekly";
  lastCheckedAt: string;
}

export interface LiveSubscription {
  id: string;
  ownerUserId: string;
  sharedSourceId: string;
  companyName: string;
  domain: string;
  logoUrl: string;
  invertInDark: boolean;
  documentTitle: string;
  category: DocumentCategory;
  sourceUrl: string;
  status: "active" | "expiring" | "paused" | "expired" | "cancelled";
  monitoringStatus?: "active" | "paused";
  expiresAt: string;
  lastCheckedAt: string;
  lastFailedAt?: string | null;
  nextCheckAt?: string | null;
}

export interface AdminAnalyticsSnapshot {
  totalUsers: number;
  totalAdmins: number;
  uniqueSharedSources: number;
  totalActiveSubscriptions: number;
  deduplicationSavingsPct: number;
  creditsUsedThisMonth: number;
  trendLabels: string[];
  signupsSeries: number[];
  subscriptionsSeries: number[];
  uniqueSourcesSeries: number[];
  creditsSeries: number[];
}

interface GlobalRuntimeStore {
  settings: RuntimeAdminSettings;
  admins: AdminAccountRecord[];
  users: UserAccountRecord[];
  sharedSources: SharedMonitoredSource[];
  subscriptions: LiveSubscription[];
  companies: PublicCatalogueCompany[];
}

declare global {
  var __silentdiffStoreV2: GlobalRuntimeStore | undefined;
}

function seedSharedSources(): SharedMonitoredSource[] {
  return PUBLIC_CATALOGUE_COMPANIES.flatMap((company) =>
    company.documents.map((doc) => ({
      id: `src_${doc.id}`,
      companyName: company.name,
      domain: company.domain,
      logoUrl: company.logoUrl,
      invertInDark: company.invertInDark,
      documentTitle: doc.title,
      category: doc.category,
      sourceUrl: doc.officialUrl,
      subscriberCount: 0,
      status: "active" as const,
      checkFrequency: "daily" as const,
      lastCheckedAt: "2026-12-06 06:00 UTC",
    })),
  );
}

function getStore(): GlobalRuntimeStore {
  if (!globalThis.__silentdiffStoreV2) {
    const cfg = loadConfig();
    globalThis.__silentdiffStoreV2 = {
      settings: {
        monthlyCreditCap: cfg.contextDevMonthlyCreditCap,
        maxActiveMonitors: cfg.contextDevMaxActiveMonitors,
        defaultWindowDays: 30,
        allowPublicSignups: true,
        killSwitchActive: cfg.flags.enableGlobalKillSwitch,
      },
      // Separate admins table (strictly isolated from users)
      admins: [
        {
          id: "adm_primary",
          email: "admin@silentdiff.local",
          displayName: "Opérateur Principal",
          passwordHash: hashPassword("Admin!SilentDiff2026"),
          createdAt: "2026-12-01",
        },
      ],
      // Separate users table with its own distinct password and ZERO pre-filled subscriptions
      users: [
        {
          id: "usr_local_1",
          email: "user@silentdiff.local",
          displayName: "Utilisateur Test",
          passwordHash: hashPassword("User!SilentDiff2026"),
          alertLanguage: "fr",
          emailAlertsEnabled: true,
          emailVerifiedAt: "2026-12-05T00:00:00.000Z",
          createdAt: "2026-12-05",
        },
      ],
      companies: [...PUBLIC_CATALOGUE_COMPANIES],
      sharedSources: seedSharedSources(),
      // Never pre-fill user subscriptions! Every user starts clean.
      subscriptions: [],
    };
  }
  return globalThis.__silentdiffStoreV2;
}

// ---------------------------------------------------------------------------
// Admin Authentication & Profile (admins table ONLY)
// ---------------------------------------------------------------------------

export function authenticateAdmin(
  email: string,
  password: string,
): Omit<AdminAccountRecord, "passwordHash"> | null {
  const normalized = email.trim().toLowerCase();
  const admin = getStore().admins.find((a) => a.email === normalized);
  if (!admin) return null;
  if (!verifyPassword(password, admin.passwordHash)) return null;
  return {
    id: admin.id,
    email: admin.email,
    displayName: admin.displayName,
    createdAt: admin.createdAt,
  };
}

export function getAdminProfile(
  adminId: string,
): Omit<AdminAccountRecord, "passwordHash"> | null {
  const admin = getStore().admins.find((a) => a.id === adminId);
  if (!admin) return null;
  return {
    id: admin.id,
    email: admin.email,
    displayName: admin.displayName,
    createdAt: admin.createdAt,
  };
}

export function updateAdminProfile(params: {
  adminId: string;
  displayName?: string;
  currentPassword?: string;
  newPassword?: string;
}):
  | { ok: true; profile: Omit<AdminAccountRecord, "passwordHash"> }
  | { ok: false; error: string } {
  const admin = getStore().admins.find((a) => a.id === params.adminId);
  if (!admin) return { ok: false, error: "ADMIN_NOT_FOUND" };

  if (params.newPassword) {
    if (
      !params.currentPassword ||
      !verifyPassword(params.currentPassword, admin.passwordHash)
    ) {
      return { ok: false, error: "INVALID_CURRENT_PASSWORD" };
    }
    if (params.newPassword.length < 10) {
      return { ok: false, error: "PASSWORD_TOO_SHORT" };
    }
    admin.passwordHash = hashPassword(params.newPassword);
  }
  if (
    typeof params.displayName === "string" &&
    params.displayName.trim().length > 0
  ) {
    admin.displayName = params.displayName.trim();
  }
  return {
    ok: true,
    profile: {
      id: admin.id,
      email: admin.email,
      displayName: admin.displayName,
      createdAt: admin.createdAt,
    },
  };
}

// ---------------------------------------------------------------------------
// User Authentication & Profile (users table ONLY)
// ---------------------------------------------------------------------------

export function authenticateOrRegisterUser(params: {
  email: string;
  password: string;
  mode: "login" | "register";
  displayName?: string;
  locale?: "en" | "fr";
}):
  | { ok: true; user: Omit<UserAccountRecord, "passwordHash"> }
  | { ok: false; error: string } {
  const store = getStore();
  const normalized = params.email.trim().toLowerCase();
  const existing = store.users.find((u) => u.email === normalized);

  if (params.mode === "register") {
    if (!store.settings.allowPublicSignups) {
      return { ok: false, error: "SIGNUPS_DISABLED" };
    }
    if (existing) {
      return { ok: false, error: "EMAIL_ALREADY_REGISTERED" };
    }
    if (params.password.length < 8) {
      return { ok: false, error: "PASSWORD_TOO_SHORT" };
    }
    const created: UserAccountRecord = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      email: normalized,
      displayName:
        params.displayName?.trim() || normalized.split("@")[0] || "User",
      passwordHash: hashPassword(params.password),
      alertLanguage: params.locale === "en" ? "en" : "fr",
      emailAlertsEnabled: false,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    store.users.push(created);
    return {
      ok: true,
      user: {
        id: created.id,
        email: created.email,
        displayName: created.displayName,
        alertLanguage: created.alertLanguage,
        emailAlertsEnabled: created.emailAlertsEnabled,
        createdAt: created.createdAt,
      },
    };
  }

  if (!existing || !verifyPassword(params.password, existing.passwordHash)) {
    return { ok: false, error: "INVALID_CREDENTIALS" };
  }
  return {
    ok: true,
    user: {
      id: existing.id,
      email: existing.email,
      displayName: existing.displayName,
      alertLanguage: existing.alertLanguage,
      emailAlertsEnabled: existing.emailAlertsEnabled,
      emailVerifiedAt: existing.emailVerifiedAt,
      createdAt: existing.createdAt,
    },
  };
}

export function getUserProfile(
  userId: string,
): Omit<UserAccountRecord, "passwordHash"> | null {
  const user = getStore().users.find((u) => u.id === userId);
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    alertLanguage: user.alertLanguage,
    emailAlertsEnabled: user.emailAlertsEnabled,
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
  };
}

export function updateUserProfile(params: {
  userId: string;
  displayName?: string;
  alertLanguage?: "en" | "fr";
  emailAlertsEnabled?: boolean;
  currentPassword?: string;
  newPassword?: string;
}):
  | { ok: true; profile: Omit<UserAccountRecord, "passwordHash"> }
  | { ok: false; error: string } {
  const user = getStore().users.find((u) => u.id === params.userId);
  if (!user) return { ok: false, error: "USER_NOT_FOUND" };

  if (params.newPassword) {
    if (
      !params.currentPassword ||
      !verifyPassword(params.currentPassword, user.passwordHash)
    ) {
      return { ok: false, error: "INVALID_CURRENT_PASSWORD" };
    }
    if (params.newPassword.length < 8) {
      return { ok: false, error: "PASSWORD_TOO_SHORT" };
    }
    user.passwordHash = hashPassword(params.newPassword);
  }
  if (
    typeof params.displayName === "string" &&
    params.displayName.trim().length > 0
  ) {
    user.displayName = params.displayName.trim();
  }
  if (params.alertLanguage === "en" || params.alertLanguage === "fr") {
    user.alertLanguage = params.alertLanguage;
  }
  if (typeof params.emailAlertsEnabled === "boolean") {
    user.emailAlertsEnabled = params.emailAlertsEnabled;
  }
  return {
    ok: true,
    profile: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      alertLanguage: user.alertLanguage,
      emailAlertsEnabled: user.emailAlertsEnabled,
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      createdAt: user.createdAt,
    },
  };
}

export function findUserByEmail(
  email: string,
): Omit<UserAccountRecord, "passwordHash"> | null {
  const normalized = email.trim().toLowerCase();
  const user = getStore().users.find((u) => u.email === normalized);
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    alertLanguage: user.alertLanguage,
    emailAlertsEnabled: user.emailAlertsEnabled,
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    createdAt: user.createdAt,
  };
}

export function markUserEmailVerified(
  userId: string,
  nowIso: string = new Date().toISOString(),
): Omit<UserAccountRecord, "passwordHash"> | null {
  const user = getStore().users.find((u) => u.id === userId);
  if (!user) return null;
  user.emailVerifiedAt = nowIso;
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    alertLanguage: user.alertLanguage,
    emailAlertsEnabled: user.emailAlertsEnabled,
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
  };
}

/**
 * Resets a user password by userId in the `users` table ONLY.
 * Never touches `admins`.
 */
export function resetUserPasswordById(
  userId: string,
  newPassword: string,
):
  { ok: true } | { ok: false; error: "USER_NOT_FOUND" | "PASSWORD_TOO_SHORT" } {
  if (newPassword.length < 8) {
    return { ok: false, error: "PASSWORD_TOO_SHORT" };
  }
  const user = getStore().users.find((u) => u.id === userId);
  if (!user) {
    return { ok: false, error: "USER_NOT_FOUND" };
  }
  user.passwordHash = hashPassword(newPassword);
  user.emailVerifiedAt ??= new Date().toISOString();
  return { ok: true };
}

export function disableUserEmailAlerts(
  userId: string,
): Omit<UserAccountRecord, "passwordHash"> | null {
  const user = getStore().users.find((u) => u.id === userId);
  if (!user) return null;
  user.emailAlertsEnabled = false;
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    alertLanguage: user.alertLanguage,
    emailAlertsEnabled: user.emailAlertsEnabled,
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    createdAt: user.createdAt,
  };
}

// ---------------------------------------------------------------------------
// Admin Settings, Shared Sources & Analytics
// ---------------------------------------------------------------------------

export function getAdminSettings(): RuntimeAdminSettings {
  return { ...getStore().settings };
}

export function updateAdminSettings(
  patch: Partial<RuntimeAdminSettings>,
): RuntimeAdminSettings {
  const store = getStore();
  if (
    typeof patch.monthlyCreditCap === "number" &&
    patch.monthlyCreditCap >= 0
  ) {
    store.settings.monthlyCreditCap = Math.floor(patch.monthlyCreditCap);
  }
  if (
    typeof patch.maxActiveMonitors === "number" &&
    patch.maxActiveMonitors >= 1
  ) {
    store.settings.maxActiveMonitors = Math.floor(patch.maxActiveMonitors);
  }
  if (
    typeof patch.defaultWindowDays === "number" &&
    patch.defaultWindowDays >= 7 &&
    patch.defaultWindowDays <= 90
  ) {
    store.settings.defaultWindowDays = Math.floor(patch.defaultWindowDays);
  }
  if (typeof patch.allowPublicSignups === "boolean") {
    store.settings.allowPublicSignups = patch.allowPublicSignups;
  }
  if (typeof patch.killSwitchActive === "boolean") {
    store.settings.killSwitchActive = patch.killSwitchActive;
  }
  return { ...store.settings };
}

export function listAllCompanies(): readonly PublicCatalogueCompany[] {
  return getStore().companies;
}

export function listSharedSources(): readonly SharedMonitoredSource[] {
  return getStore().sharedSources;
}

export function demoCatalogueSources() {
  return getStore().sharedSources.filter(
    (source) => source.listedByAdmin && !source.pausedByAdmin,
  );
}

export function toggleSharedSourceStatus(
  sourceId: string,
  paused?: boolean,
): SharedMonitoredSource | null {
  const target = getStore().sharedSources.find((s) => s.id === sourceId);
  if (!target) return null;
  target.pausedByAdmin = paused ?? target.status === "active";
  target.status = target.pausedByAdmin ? "paused" : "active";
  return { ...target };
}

export function addCatalogueSource(params: {
  name: string;
  domain: string;
  documentTitle: string;
  sourceUrl: string;
  category: DocumentCategory;
  logoUrl?: string;
  invertInDark?: boolean;
}): SharedMonitoredSource | null {
  const validated = validateAndNormalizePublicUrl(params.sourceUrl);
  const store = getStore();
  const existing = store.sharedSources.find(
    (s) => s.sourceUrl === validated.canonicalUrl,
  );
  if (existing) return null;
  const source: SharedMonitoredSource = {
    listedByAdmin: true,
    id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    companyName: params.name.trim(),
    domain: params.domain.trim().toLowerCase(),
    logoUrl: params.logoUrl ?? "/logo.png",
    invertInDark: params.invertInDark ?? false,
    documentTitle: params.documentTitle.trim(),
    category: params.category,
    sourceUrl: validated.canonicalUrl,
    subscriberCount: 0,
    status: "active",
    checkFrequency: "daily",
    lastCheckedAt:
      new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
  };
  store.sharedSources = [source, ...store.sharedSources];
  return source;
}

export function getAdminAnalytics(): AdminAnalyticsSnapshot {
  const store = getStore();
  const activeSubs = store.subscriptions.filter(
    (s) => s.status !== "cancelled",
  );
  const activeSharedSources = store.sharedSources.filter(
    (s) => s.status === "active",
  );
  const totalSubs = activeSubs.length;
  const uniqueFollowedSources = new Set(activeSubs.map((s) => s.sharedSourceId))
    .size;
  const savingsPct =
    totalSubs > 1 && uniqueFollowedSources > 0
      ? Math.round(((totalSubs - uniqueFollowedSources) / totalSubs) * 100)
      : 0;

  return {
    totalUsers: store.users.length,
    totalAdmins: store.admins.length,
    uniqueSharedSources: activeSharedSources.length,
    totalActiveSubscriptions: totalSubs,
    deduplicationSavingsPct: savingsPct,
    creditsUsedThisMonth: 60,
    trendLabels: ["J-6", "J-5", "J-4", "J-3", "J-2", "Hier", "Auj."],
    signupsSeries: [0, 0, 1, 1, 1, 1, store.users.length],
    subscriptionsSeries: [0, 0, 0, 0, 0, 0, totalSubs],
    uniqueSourcesSeries: [
      Math.max(1, activeSharedSources.length - 3),
      Math.max(1, activeSharedSources.length - 2),
      Math.max(1, activeSharedSources.length - 2),
      Math.max(1, activeSharedSources.length - 1),
      Math.max(1, activeSharedSources.length - 1),
      activeSharedSources.length,
      activeSharedSources.length,
    ],
    creditsSeries: [0, 10, 20, 30, 50, 60, 60],
  };
}

// ---------------------------------------------------------------------------
// User Subscriptions (with global shared-source deduplication!)
// ---------------------------------------------------------------------------

export function listUserSubscriptions(userId: string): LiveSubscription[] {
  const store = getStore();
  const now = Date.now();
  return store.subscriptions
    .filter((s) => s.ownerUserId === userId && s.status !== "cancelled")
    .map((subscription) => {
      const source = store.sharedSources.find(
        (s) => s.id === subscription.sharedSourceId,
      );
      return {
        ...subscription,
        status:
          Date.parse(subscription.expiresAt) <= now
            ? "expired"
            : subscription.status,
        monitoringStatus:
          store.settings.killSwitchActive || source?.status !== "active"
            ? "paused"
            : "active",
      };
    });
}

export function addUserSubscription(params: {
  userId: string;
  companyName: string;
  domain: string;
  documentTitle: string;
  category?: DocumentCategory;
  sourceUrl: string;
  logoUrl?: string;
  invertInDark?: boolean;
}): LiveSubscription | null {
  const store = getStore();
  const validated = validateAndNormalizePublicUrl(params.sourceUrl);
  let shared = store.sharedSources.find(
    (s) => s.sourceUrl === validated.canonicalUrl,
  );
  if (store.settings.killSwitchActive || shared?.pausedByAdmin) return null;
  const now = new Date();
  const duplicate = store.subscriptions.find(
    (s) =>
      s.ownerUserId === params.userId &&
      s.sourceUrl === validated.canonicalUrl &&
      s.status !== "cancelled",
  );
  if (duplicate) {
    if (Date.parse(duplicate.expiresAt) <= now.getTime())
      duplicate.expiresAt = renewalDate(
        duplicate.expiresAt,
        store.settings.defaultWindowDays,
        now,
      ).toISOString();
    duplicate.status = "active";
    return { ...duplicate };
  }

  if (!shared) {
    const parsedHost = new URL(validated.canonicalUrl).hostname.replace(
      /^www\./,
      "",
    );
    shared = {
      id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      companyName: params.companyName.trim(),
      domain: (params.domain.trim() || parsedHost).toLowerCase(),
      logoUrl: params.logoUrl ?? "/logo.png",
      invertInDark: params.invertInDark ?? false,
      documentTitle: params.documentTitle.trim(),
      category: params.category ?? "pricing",
      sourceUrl: validated.canonicalUrl,
      subscriberCount: 0,
      status: "active",
      checkFrequency: "daily",
      lastCheckedAt:
        new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    };
    store.sharedSources = [shared, ...store.sharedSources];
  }
  shared.subscriberCount += 1;

  const expires = computeExpiryUtc(
    now,
    store.settings.defaultWindowDays,
  ).toISOString();

  const sub: LiveSubscription = {
    id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ownerUserId: params.userId,
    sharedSourceId: shared.id,
    companyName: params.companyName.trim(),
    domain: shared.domain,
    logoUrl: shared.logoUrl,
    invertInDark: shared.invertInDark,
    documentTitle: params.documentTitle.trim(),
    category: shared.category,
    sourceUrl: validated.canonicalUrl,
    status: "active",
    expiresAt: expires,
    lastCheckedAt: shared.lastCheckedAt,
  };
  store.subscriptions = [sub, ...store.subscriptions];
  return { ...sub };
}

export function mutateUserSubscription(params: {
  id: string;
  userId: string;
  action: SubscriptionAction;
}): LiveSubscription | null {
  const store = getStore();
  const target = store.subscriptions.find(
    (s) => s.id === params.id && s.ownerUserId === params.userId,
  );
  if (!target || target.status === "cancelled") return null;
  const shared = store.sharedSources.find(
    (s) => s.id === target.sharedSourceId,
  );
  if (
    (store.settings.killSwitchActive || shared?.pausedByAdmin) &&
    (params.action === "renew" || params.action === "resume")
  )
    return null;
  if (params.action === "renew") {
    target.status = "active";
    target.expiresAt = renewalDate(
      target.expiresAt,
      store.settings.defaultWindowDays,
      new Date(),
    ).toISOString();
  } else if (params.action === "cancel") {
    target.status = "cancelled";
    if (shared && shared.subscriberCount > 0) {
      shared.subscriberCount -= 1;
    }
  } else {
    if (Date.parse(target.expiresAt) <= Date.now()) return null;
    target.status = params.action === "pause" ? "paused" : "active";
  }
  return { ...target };
}
