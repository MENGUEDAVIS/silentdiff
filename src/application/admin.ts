import { isSameOriginJson } from "./http";
import { sessionCookie } from "@/application/request-session";
import { verifySessionToken } from "@/application/auth";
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
  if (config.demoMode) return authenticateAdmin(email, password);
  const account = await getRuntimePostgresRepository().findAdminByEmail(email);
  return account && verifyPassword(password, account.passwordHash)
    ? publicProfile(account)
    : null;
}

export async function requireAdmin(request?: Request) {
  const config = loadConfig();
  const token = await sessionCookie(request);
  const session = verifySessionToken(
    token,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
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
  if (input.newPassword) {
    const account = await repository.findAdminByEmail(profile.email);
    if (
      account?.id !== profile.id ||
      !input.currentPassword ||
      !verifyPassword(input.currentPassword, account.passwordHash)
    ) {
      return { ok: false, error: "INVALID_CURRENT_PASSWORD" };
    }
  }
  const updated = await repository.updateAdminProfile({
    adminId: profile.id,
    displayName: input.displayName,
    passwordHash: input.newPassword
      ? hashPassword(input.newPassword)
      : undefined,
  });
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
