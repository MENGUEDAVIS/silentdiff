import { NextResponse } from "next/server";
import { requestSession } from "@/application/request-session";
import { listSubscriptionsForUser } from "@/application/subscription-view";
import { loadConfig } from "@/config";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const config = loadConfig();
  const session = await requestSession(config, { request, checkAccount: true });
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  if (session.role !== "user")
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const subscription = (
    await listSubscriptionsForUser(session.userId, config)
  ).find((item) => item.id === id);
  if (!subscription)
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ subscription });
}
