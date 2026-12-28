import { isSameOriginJson } from "./http";
import {
  sessionCookie,
  sessionForConfig,
  SESSION_SECONDS,
} from "@/application/request-session";
import { randomUUID } from "node:crypto";
import { hashSingleUseToken } from "./tokens";
import { signSessionToken } from "@/application/auth";
import { hashPassword, verifyPassword } from "@/application/passwords";
import {
  authenticateAdmin,
  getAdminAnalytics,
  getAdminProfile,
  getAdminSettings,
  listSharedSources,
  updateAdminProfile,
  type AdminAccountRecord,
} from "@/application/runtime-state";
import { loadConfig, type AppConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

function publicProfile({
  id,
  email,
  displayName,
  createdAt,
}: AdminAccountRecord) {
  return { id, email, displayName, createdAt };
}

export async function authenticateOperator(
  config: AppConfig,
  email: string,
  password: string,
) {
  const repo = config.demoMode ? null : getRuntimePostgresRepository();
  const account = repo ? await repo.findAdminByEmail(email) : null;
  const admin = config.demoMode
    ? authenticateAdmin(email, password)
    : account && verifyPassword(password, account.passwordHash)
      ? account
      : null;
  if (!admin) return null;
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const token = signSessionToken(
    {
      userId: admin.id,
      email: admin.email,
      role: "instance_admin",
      exp,
      sid: repo ? randomUUID() : undefined,
    },
    config.sessionSecret,
  );
  if (
    repo &&
    (!account ||
      !(await repo.adminSessions.issue(
        admin.id,
        account.passwordHash,
        hashSingleUseToken(token),
        exp,
      )))
  )
    return null;
  return token;
}

export async function requireAdmin(request?: Request) {
  const config = loadConfig();
  const session = await sessionForConfig(await sessionCookie(request), config);
  if (session?.role !== "instance_admin") return null;
  if (config.demoMode) {
    const profile = getAdminProfile(session.userId);
    return profile?.email === session.email ? { profile, config } : null;
  }

  // Reject stale sessions, including previously issued demo operator cookies.
  const account = await getRuntimePostgresRepository().findAdminByEmail(
    session.email,
  );
  return account?.id === session.userId
    ? { profile: publicProfile(account), config }
    : null;
}

export async function requireAdminMutation(request: Request) {
  const auth = await requireAdmin(request);
  return auth && isSameOriginJson(request, auth.config.appBaseUrl)
    ? auth
    : null;
}

export async function changeAdminProfile(
  auth: NonNullable<Awaited<ReturnType<typeof requireAdmin>>>,
  input: {
    displayName?: string;
    currentPassword?: string;
    newPassword?: string;
  },
): Promise<ReturnType<typeof updateAdminProfile>> {
  const { config, profile } = auth;
  if (config.demoMode)
    return updateAdminProfile({ adminId: profile.id, ...input });
  const repository = getRuntimePostgresRepository();
  let expectedHash: string | undefined;
  if (input.newPassword) {
    const account = await repository.findAdminByEmail(profile.email);
    if (
      account?.id !== profile.id ||
      !input.currentPassword ||
      !verifyPassword(input.currentPassword, account.passwordHash)
    ) {
      return { ok: false, error: "INVALID_CURRENT_PASSWORD" };
    }
    expectedHash = account.passwordHash;
  }
  const updated = await repository.updateAdminProfile(
    {
      adminId: profile.id,
      displayName: input.displayName,
      passwordHash: input.newPassword
        ? hashPassword(input.newPassword)
        : undefined,
    },
    expectedHash,
  );
  return updated
    ? { ok: true, profile: publicProfile(updated) }
    : { ok: false, error: "ADMIN_NOT_FOUND" };
}

export async function loadAdminPanel(config: AppConfig) {
  if (config.demoMode) {
    return {
      settings: getAdminSettings(),
      sharedSources: listSharedSources(),
      analytics: getAdminAnalytics(),
    };
  }
  const repository = getRuntimePostgresRepository();
  const [settings, overview, library, regional] = await Promise.all([
    repository.getInstanceSettings(),
    repository.getAdminOverview(),
    repository.library.list(),
    repository.library.regional(true),
  ]);
  return { settings, ...overview, library, regional };
}
