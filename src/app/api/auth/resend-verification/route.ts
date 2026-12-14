import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requestAccountMail } from "@/application/account-mail";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { getUserAuthStore } from "@/application/user-auth-store";
import { loadConfig } from "@/config";

export async function POST(request: Request) {
  const config = loadConfig();
  const rawToken = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
  if (!session || session.role !== "user")
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const user = await getUserAuthStore().getUserProfile(session.userId);
  if (!user || user.email !== session.email)
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (user.emailVerifiedAt) return NextResponse.json({ verified: true });
  const locale =
    new URL(request.url).searchParams.get("locale") === "fr" ? "fr" : "en";
  const delivery = await requestAccountMail(config, {
    userId: user.id,
    email: user.email,
    locale,
    purpose: "verify_email",
  });
  return NextResponse.json(
    { delivery },
    {
      status:
        delivery === "sent"
          ? 200
          : delivery === "queued"
            ? 202
            : delivery === "limited"
              ? 429
              : 503,
    },
  );
}
