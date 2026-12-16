import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createEmailProvider, renderDeletionCode } from "@/adapters/email";
import { readCookieFromRequest, SESSION_COOKIE_NAME } from "@/application/auth";
import { clearSignIn } from "@/application/clear-sign-in";
import { sessionForConfig } from "@/application/request-session";
import { hashSingleUseToken } from "@/application/tokens";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import {
  deletionRequest,
  deletionConfirmation,
} from "@/domain/account-deletion";

function reply(status: number, error?: string) {
  return NextResponse.json(error ? { error } : { ok: true }, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(status === 429 ? { "Retry-After": "60" } : {}),
    },
  });
}

async function handle(request: Request, action: "request" | "confirm") {
  const config = loadConfig();
  if (
    config.demoMode ||
    request.headers.get("origin") !== config.appBaseUrl ||
    request.headers.get("content-type")?.split(";")[0]?.trim() !==
      "application/json"
  )
    return reply(403, "FORBIDDEN");
  const token = readCookieFromRequest(request, SESSION_COOKIE_NAME);
  if (!token) return reply(401, "UNAUTHORIZED");
  try {
    const session = await sessionForConfig(token, config);
    if (session?.role !== "user" || !session.sid)
      return reply(403, "SIGN_IN_AGAIN");
    const owner = {
      userId: session.userId,
      sessionHash: hashSingleUseToken(token),
    };
    const payload: unknown = await request.json().catch(() => null);
    const repo = getRuntimePostgresRepository();
    if (action === "request") {
      const input = deletionRequest.safeParse(payload);
      if (!input.success) return reply(400, "INVALID_INPUT");
      const code = randomBytes(16).toString("base64url");
      const challenge = await repo.accountDeletion.request({
        ...owner,
        codeHash: hashSingleUseToken(code),
      });
      if (challenge.status === "limited") return reply(429, "DELETION_LIMIT");
      if (challenge.status === "forbidden") return reply(403, "SIGN_IN_AGAIN");
      try {
        await createEmailProvider(config).send(
          renderDeletionCode({
            notificationKey: `delete_account:${randomUUID()}`,
            to: challenge.email,
            locale: input.data.locale,
            code,
          }),
        );
      } catch {
        console.warn("Account deletion confirmation could not be sent.");
        return reply(503, "DELETION_MAIL_FAILED");
      }
      return reply(200);
    }

    const input = deletionConfirmation.safeParse(payload);
    if (!input.success) return reply(400, "INVALID_DELETION_CODE");
    // Coordinate with subscription activation. No network call inside the transaction.
    const removed = await repo.withContextMonitorLocks([], (locked) =>
      locked.accountDeletion.confirm({
        ...owner,
        codeHash: hashSingleUseToken(input.data.code),
      }),
    );
    if (!removed) return reply(400, "INVALID_DELETION_CODE");
    const response = reply(200);
    clearSignIn(response, config);
    return response;
  } catch {
    console.error("Account deletion request failed.", { action });
    return reply(503, "ACCOUNT_UNAVAILABLE");
  }
}

export function POST(request: Request) {
  return handle(request, "request");
}
export function DELETE(request: Request) {
  return handle(request, "confirm");
}
