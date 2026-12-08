import { hashPassword, verifyPassword } from "@/application/passwords";
import {
  authenticateOrRegisterUser as authenticateInMemory,
  disableUserEmailAlerts as disableEmailAlertsInMemory,
  findUserByEmail as findUserInMemory,
  getUserProfile as getProfileInMemory,
  markUserEmailVerified as markEmailVerifiedInMemory,
  resetUserPasswordById,
  updateUserProfile as updateProfileInMemory,
  type UserAccountRecord,
} from "@/application/runtime-state";
import {
  consumeToken as consumeTokenInMemory,
  generateSingleUseToken,
  hashSingleUseToken,
  issueToken as issueTokenInMemory,
  type ConsumedSingleUseToken,
  type IssuedSingleUseToken,
  type SingleUseTokenPurpose,
} from "@/application/tokens";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import type { PostgresRepository, UserRecord } from "@/db/repository";

type UserProfile = Omit<UserAccountRecord, "passwordHash">;
export type PersistentUserRepository = Pick<
  PostgresRepository,
  | "getInstanceSettings"
  | "findUserByEmail"
  | "findUserById"
  | "createUser"
  | "markUserEmailVerified"
  | "updateUserProfile"
  | "storeAuthToken"
  | "consumeAuthToken"
  | "resetPasswordWithAuthToken"
>;

export type UserAuthenticationResult =
  | { readonly ok: true; readonly user: UserProfile }
  | { readonly ok: false; readonly error: string };

export type UserProfileUpdateResult =
  | { readonly ok: true; readonly profile: UserProfile }
  | { readonly ok: false; readonly error: string };

export type ConsumedAuthToken = Pick<
  ConsumedSingleUseToken,
  "userId" | "purpose"
>;

export interface UserAuthStore {
  authenticateOrRegister(params: {
    readonly email: string;
    readonly password: string;
    readonly mode: "login" | "register";
    readonly displayName?: string;
    readonly locale?: "en" | "fr";
  }): Promise<UserAuthenticationResult>;
  findUserByEmail(email: string): Promise<UserProfile | null>;
  getUserProfile(userId: string): Promise<UserProfile | null>;
  updateUserProfile(params: {
    readonly userId: string;
    readonly displayName?: string;
    readonly alertLanguage?: "en" | "fr";
    readonly emailAlertsEnabled?: boolean;
    readonly currentPassword?: string;
    readonly newPassword?: string;
  }): Promise<UserProfileUpdateResult>;
  markUserEmailVerified(
    userId: string,
    nowIso?: string,
  ): Promise<UserProfile | null>;
  disableUserEmailAlerts(userId: string): Promise<UserProfile | null>;
  issueToken(params: {
    readonly purpose: SingleUseTokenPurpose;
    readonly userId: string;
    readonly email: string;
    readonly ttlMs: number;
    readonly nowMs?: number;
  }): Promise<IssuedSingleUseToken>;
  consumeToken(params: {
    readonly rawToken: string;
    readonly expectedPurpose: SingleUseTokenPurpose;
    readonly expectedUserId?: string;
    readonly nowMs?: number;
  }): Promise<ConsumedAuthToken | null>;
  resetPasswordWithToken(
    rawToken: string,
    newPassword: string,
  ): Promise<
    | { readonly ok: true }
    | {
        readonly ok: false;
        readonly error:
          "INVALID_TOKEN" | "USER_NOT_FOUND" | "PASSWORD_TOO_SHORT";
      }
  >;
  findOrCreateOAuthUser(params: {
    readonly email: string;
    readonly displayName: string;
    readonly emailVerified: boolean;
    readonly locale: "en" | "fr";
  }): Promise<UserProfile | null>;
}

function toUserProfile(user: UserRecord): UserProfile {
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

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

class InMemoryUserAuthStore implements UserAuthStore {
  public async authenticateOrRegister(params: {
    readonly email: string;
    readonly password: string;
    readonly mode: "login" | "register";
    readonly displayName?: string;
    readonly locale?: "en" | "fr";
  }): Promise<UserAuthenticationResult> {
    return authenticateInMemory(params);
  }

  public async findUserByEmail(email: string): Promise<UserProfile | null> {
    return findUserInMemory(email);
  }

  public async getUserProfile(userId: string): Promise<UserProfile | null> {
    return getProfileInMemory(userId);
  }

  public async updateUserProfile(params: {
    readonly userId: string;
    readonly displayName?: string;
    readonly alertLanguage?: "en" | "fr";
    readonly emailAlertsEnabled?: boolean;
    readonly currentPassword?: string;
    readonly newPassword?: string;
  }): Promise<UserProfileUpdateResult> {
    return updateProfileInMemory(params);
  }

  public async markUserEmailVerified(
    userId: string,
    nowIso?: string,
  ): Promise<UserProfile | null> {
    return markEmailVerifiedInMemory(userId, nowIso);
  }

  public async disableUserEmailAlerts(
    userId: string,
  ): Promise<UserProfile | null> {
    return disableEmailAlertsInMemory(userId);
  }

  public async issueToken(params: {
    readonly purpose: SingleUseTokenPurpose;
    readonly userId: string;
    readonly email: string;
    readonly ttlMs: number;
    readonly nowMs?: number;
  }): Promise<IssuedSingleUseToken> {
    return issueTokenInMemory(params);
  }

  public async consumeToken(params: {
    readonly rawToken: string;
    readonly expectedPurpose: SingleUseTokenPurpose;
    readonly expectedUserId?: string;
    readonly nowMs?: number;
  }): Promise<ConsumedAuthToken | null> {
    const consumed = consumeTokenInMemory(params);
    return consumed
      ? { userId: consumed.userId, purpose: consumed.purpose }
      : null;
  }

  public async resetPasswordWithToken(
    rawToken: string,
    newPassword: string,
  ): Promise<
    | { readonly ok: true }
    | {
        readonly ok: false;
        readonly error:
          "INVALID_TOKEN" | "USER_NOT_FOUND" | "PASSWORD_TOO_SHORT";
      }
  > {
    const consumed = consumeTokenInMemory({
      rawToken,
      expectedPurpose: "reset_password",
    });
    if (!consumed) return { ok: false, error: "INVALID_TOKEN" };
    return resetUserPasswordById(consumed.userId, newPassword);
  }

  public async findOrCreateOAuthUser(): Promise<UserProfile | null> {
    return null;
  }
}

export class PostgresUserAuthStore implements UserAuthStore {
  constructor(private readonly repository: PersistentUserRepository) {}

  public async authenticateOrRegister(params: {
    readonly email: string;
    readonly password: string;
    readonly mode: "login" | "register";
    readonly displayName?: string;
    readonly locale?: "en" | "fr";
  }): Promise<UserAuthenticationResult> {
    const email = params.email.trim().toLowerCase();
    const locale = params.locale === "en" ? "en" : "fr";
    const displayName =
      params.displayName?.trim() || email.split("@")[0] || "User";

    if (params.mode === "register") {
      const settings = await this.repository.getInstanceSettings();
      if (!settings.allowPublicSignups) {
        return { ok: false, error: "SIGNUPS_DISABLED" };
      }
      if (params.password.length < 8) {
        return { ok: false, error: "PASSWORD_TOO_SHORT" };
      }
      if (await this.repository.findUserByEmail(email)) {
        return { ok: false, error: "EMAIL_ALREADY_REGISTERED" };
      }

      try {
        const user = await this.repository.createUser({
          email,
          displayName,
          passwordHash: hashPassword(params.password),
          preferredLocale: locale,
          alertLanguage: locale,
          emailAlertsEnabled: true,
        });
        return { ok: true, user: toUserProfile(user) };
      } catch (error: unknown) {
        if (isUniqueViolation(error)) {
          return { ok: false, error: "EMAIL_ALREADY_REGISTERED" };
        }
        throw error;
      }
    }

    const user = await this.repository.findUserByEmail(email);
    if (
      !user ||
      user.status !== "active" ||
      !user.passwordHash ||
      !verifyPassword(params.password, user.passwordHash)
    ) {
      return { ok: false, error: "INVALID_CREDENTIALS" };
    }
    return { ok: true, user: toUserProfile(user) };
  }

  public async findUserByEmail(email: string): Promise<UserProfile | null> {
    const user = await this.repository.findUserByEmail(email);
    return user ? toUserProfile(user) : null;
  }

  public async getUserProfile(userId: string): Promise<UserProfile | null> {
    const user = await this.repository.findUserById(userId);
    return user ? toUserProfile(user) : null;
  }

  public async updateUserProfile(params: {
    readonly userId: string;
    readonly displayName?: string;
    readonly alertLanguage?: "en" | "fr";
    readonly emailAlertsEnabled?: boolean;
    readonly currentPassword?: string;
    readonly newPassword?: string;
  }): Promise<UserProfileUpdateResult> {
    const currentUser = await this.repository.findUserById(params.userId);
    if (!currentUser) return { ok: false, error: "USER_NOT_FOUND" };

    let passwordHash: string | undefined;
    if (params.newPassword) {
      if (
        !params.currentPassword ||
        !currentUser.passwordHash ||
        !verifyPassword(params.currentPassword, currentUser.passwordHash)
      ) {
        return { ok: false, error: "INVALID_CURRENT_PASSWORD" };
      }
      if (params.newPassword.length < 8) {
        return { ok: false, error: "PASSWORD_TOO_SHORT" };
      }
      passwordHash = hashPassword(params.newPassword);
    }

    const updated = await this.repository.updateUserProfile({
      userId: params.userId,
      displayName: params.displayName?.trim() || undefined,
      alertLanguage: params.alertLanguage,
      emailAlertsEnabled: params.emailAlertsEnabled,
      passwordHash,
    });
    if (!updated) return { ok: false, error: "USER_NOT_FOUND" };
    return { ok: true, profile: toUserProfile(updated) };
  }

  public async markUserEmailVerified(
    userId: string,
    nowIso?: string,
  ): Promise<UserProfile | null> {
    const user = await this.repository.markUserEmailVerified(userId, nowIso);
    return user ? toUserProfile(user) : null;
  }

  public async disableUserEmailAlerts(
    userId: string,
  ): Promise<UserProfile | null> {
    const user = await this.repository.updateUserProfile({
      userId,
      emailAlertsEnabled: false,
    });
    return user ? toUserProfile(user) : null;
  }

  public async issueToken(params: {
    readonly purpose: SingleUseTokenPurpose;
    readonly userId: string;
    readonly email: string;
    readonly ttlMs: number;
    readonly nowMs?: number;
  }): Promise<IssuedSingleUseToken> {
    if (!Number.isFinite(params.ttlMs) || params.ttlMs <= 0) {
      throw new Error(
        "Token TTL must be a positive finite duration in milliseconds.",
      );
    }
    const now = params.nowMs ?? Date.now();
    const expiresAt = new Date(now + params.ttlMs).toISOString();
    const { rawToken, tokenHash } = generateSingleUseToken();
    await this.repository.storeAuthToken({
      userId: params.userId,
      purpose: params.purpose,
      tokenHash,
      expiresAtIso: expiresAt,
    });
    return { rawToken, tokenHash, expiresAt };
  }

  public async consumeToken(params: {
    readonly rawToken: string;
    readonly expectedPurpose: SingleUseTokenPurpose;
    readonly expectedUserId?: string;
    readonly nowMs?: number;
  }): Promise<ConsumedAuthToken | null> {
    const record = await this.repository.consumeAuthToken(
      hashSingleUseToken(params.rawToken),
      params.expectedPurpose,
      new Date(params.nowMs ?? Date.now()).toISOString(),
      params.expectedUserId,
    );
    return record ? { userId: record.userId, purpose: record.purpose } : null;
  }

  public async resetPasswordWithToken(
    rawToken: string,
    newPassword: string,
  ): Promise<
    | { readonly ok: true }
    | {
        readonly ok: false;
        readonly error:
          "INVALID_TOKEN" | "USER_NOT_FOUND" | "PASSWORD_TOO_SHORT";
      }
  > {
    if (newPassword.length < 8) {
      return { ok: false, error: "PASSWORD_TOO_SHORT" };
    }
    const user = await this.repository.resetPasswordWithAuthToken(
      hashSingleUseToken(rawToken),
      hashPassword(newPassword),
      new Date().toISOString(),
    );
    return user ? { ok: true } : { ok: false, error: "INVALID_TOKEN" };
  }

  public async findOrCreateOAuthUser(params: {
    readonly email: string;
    readonly displayName: string;
    readonly emailVerified: boolean;
    readonly locale: "en" | "fr";
  }): Promise<UserProfile | null> {
    const email = params.email.trim().toLowerCase();
    const existing = await this.repository.findUserByEmail(email);
    if (existing) {
      return existing.status === "active" ? toUserProfile(existing) : null;
    }

    const settings = await this.repository.getInstanceSettings();
    if (!settings.allowPublicSignups) return null;
    try {
      const user = await this.repository.createUser({
        email,
        displayName: params.displayName,
        passwordHash: null,
        preferredLocale: params.locale,
        alertLanguage: params.locale,
        emailAlertsEnabled: true,
        emailVerified: params.emailVerified,
      });
      return toUserProfile(user);
    } catch (error: unknown) {
      if (!isUniqueViolation(error)) throw error;
      const user = await this.repository.findUserByEmail(email);
      return user?.status === "active" ? toUserProfile(user) : null;
    }
  }
}

let memoryUserAuthStore: InMemoryUserAuthStore | undefined;

export function getUserAuthStore(): UserAuthStore {
  const config = loadConfig();
  if (config.demoMode) {
    memoryUserAuthStore ??= new InMemoryUserAuthStore();
    return memoryUserAuthStore;
  }
  return new PostgresUserAuthStore(getRuntimePostgresRepository());
}
