import { describe, expect, it } from "vitest";
import {
  PostgresUserAuthStore,
  type PersistentUserRepository,
} from "@/application/user-auth-store";
import type { AuthTokenRecord, UserRecord } from "@/db/repository";

function createPersistentUserRepository(): PersistentUserRepository {
  let user: UserRecord | null = null;
  const tokens = new Map<string, AuthTokenRecord>();
  const nowIso = "2026-12-08T12:00:00.000Z";

  const store: PersistentUserRepository = {
    async getInstanceSettings() {
      return {
        id: 1,
        monthlyCreditCap: 10_000,
        maxActiveMonitors: 85,
        defaultWindowDays: 30,
        allowPublicSignups: true,
        killSwitchActive: false,
        updatedAt: nowIso,
      };
    },
    async findUserByEmail(email) {
      return user?.email === email.trim().toLowerCase() ? user : null;
    },
    async findUserById(userId) {
      return user?.id === userId ? user : null;
    },
    async createUser(input) {
      const created: UserRecord = {
        googleLinked: false,
        googlePictureUrl: null,
        id: "00000000-0000-0000-0000-000000000001",
        email: input.email.trim().toLowerCase(),
        emailVerified: input.emailVerified ?? false,
        emailVerifiedAt: null,
        displayName: input.displayName ?? "",
        passwordHash: input.passwordHash ?? null,
        preferredLocale: input.preferredLocale ?? "en",
        alertLanguage: input.alertLanguage ?? input.preferredLocale ?? "en",
        emailAlertsEnabled: input.emailAlertsEnabled ?? true,
        role: "user",
        status: "active",
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      user = created;
      return created;
    },
    async markUserEmailVerified(userId, verifiedAt = nowIso) {
      if (!user || user.id !== userId) return null;
      user = { ...user, emailVerified: true, emailVerifiedAt: verifiedAt };
      return user;
    },
    async updateUserProfile(input) {
      if (!user || user.id !== input.userId) return null;
      user = {
        ...user,
        displayName: input.displayName ?? user.displayName,
        alertLanguage: input.alertLanguage ?? user.alertLanguage,
        emailAlertsEnabled: input.emailAlertsEnabled ?? user.emailAlertsEnabled,
        passwordHash: input.passwordHash ?? user.passwordHash,
      };
      return user;
    },
    async storeAuthToken(input) {
      const token: AuthTokenRecord = {
        id: "token-id",
        userId: input.userId,
        purpose: input.purpose,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAtIso,
        consumedAt: null,
        createdAt: nowIso,
      };
      tokens.set(input.tokenHash, token);
      return token;
    },
    async consumeAuthToken(tokenHash, purpose, atIso, expectedUserId) {
      const token = tokens.get(tokenHash);
      if (
        !token ||
        token.purpose !== purpose ||
        token.consumedAt !== null ||
        token.expiresAt <= atIso ||
        (expectedUserId !== undefined && token.userId !== expectedUserId)
      ) {
        return null;
      }
      const consumed = { ...token, consumedAt: atIso };
      tokens.set(tokenHash, consumed);
      return consumed;
    },
    async resetPasswordWithAuthToken(tokenHash, passwordHash, atIso) {
      const token = tokens.get(tokenHash);
      if (
        !user ||
        !token ||
        token.purpose !== "reset_password" ||
        token.consumedAt !== null ||
        token.expiresAt <= atIso
      ) {
        return null;
      }
      user = { ...user, passwordHash };
      tokens.set(tokenHash, { ...token, consumedAt: atIso });
      return user;
    },
  };
  return store;
}

describe("Postgres user authentication store", () => {
  it("uses the persistent repository for registration, login, and password reset", async () => {
    const store = new PostgresUserAuthStore(createPersistentUserRepository());
    const registration = await store.authenticateOrRegister({
      email: "Alice@Example.com",
      password: "OldPassword!2026",
      mode: "register",
      displayName: "Alice",
      locale: "en",
    });

    expect(registration.ok).toBe(true);
    if (!registration.ok) return;
    expect(registration.user.email).toBe("alice@example.com");
    expect(
      await store.authenticateOrRegister({
        email: "alice@example.com",
        password: "OldPassword!2026",
        mode: "login",
      }),
    ).toMatchObject({ ok: true });

    const issued = await store.issueToken({
      purpose: "reset_password",
      userId: registration.user.id,
      email: registration.user.email,
      ttlMs: 60 * 60 * 1000,
    });
    expect(issued.rawToken).not.toBe(issued.tokenHash);
    expect(
      await store.resetPasswordWithToken(issued.rawToken, "NewPassword!2026"),
    ).toEqual({ ok: true });
    expect(
      await store.resetPasswordWithToken(
        issued.rawToken,
        "ReplayPassword!2026",
      ),
    ).toEqual({ ok: false, error: "INVALID_TOKEN" });
    expect(
      await store.authenticateOrRegister({
        email: "alice@example.com",
        password: "OldPassword!2026",
        mode: "login",
      }),
    ).toEqual({ ok: false, error: "INVALID_CREDENTIALS" });
    expect(
      await store.authenticateOrRegister({
        email: "alice@example.com",
        password: "NewPassword!2026",
        mode: "login",
      }),
    ).toMatchObject({ ok: true });
  });

  it("does not consume an email-verification token when it belongs to another user", async () => {
    const store = new PostgresUserAuthStore(createPersistentUserRepository());
    const registration = await store.authenticateOrRegister({
      email: "alice@example.com",
      password: "OldPassword!2026",
      mode: "register",
    });
    if (!registration.ok) throw new Error("Test user registration failed.");

    const issued = await store.issueToken({
      purpose: "verify_email",
      userId: registration.user.id,
      email: registration.user.email,
      ttlMs: 60 * 60 * 1000,
    });

    expect(
      await store.consumeToken({
        rawToken: issued.rawToken,
        expectedPurpose: "verify_email",
        expectedUserId: "00000000-0000-0000-0000-000000000002",
      }),
    ).toBeNull();
    expect(
      await store.consumeToken({
        rawToken: issued.rawToken,
        expectedPurpose: "verify_email",
        expectedUserId: registration.user.id,
      }),
    ).toEqual({
      userId: registration.user.id,
      purpose: "verify_email",
    });
  });
});
