import { NextResponse } from "next/server";
import { z } from "zod";
import { readCookieFromRequest } from "@/application/auth";
import { requestSession } from "@/application/request-session";
import { buildPublicRedirectUrl } from "@/application/http";
import {
  browserReadingOwner,
  visibleReading,
  hasSourcedAnswer,
  memoryReadingStore,
} from "@/application/supplied-reading";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

export async function POST(request: Request) {
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree)
    return new Response(null, { status: 404 });
  if (request.headers.get("origin") !== config.appBaseUrl)
    return new Response(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  const input = z
    .object({
      browser: z.uuid(),
      id: z.uuid(),
      locale: z.enum(["en", "fr"]),
      useful: z.enum(["yes", "no"]),
    })
    .safeParse({
      browser: readCookieFromRequest(request, "sd_bya"),
      id: form?.get("reading"),
      locale: form?.get("locale"),
      useful: form?.get("useful"),
    });
  if (!input.success) return new Response(null, { status: 400 });
  const { browser, id, locale, useful } = input.data;
  const session = await requestSession(config, { request });
  const reading = await visibleReading(config, browser, id, session?.userId);
  if (!reading || !hasSourcedAnswer(reading))
    return new Response(null, { status: 404 });
  if (!reading.rated) {
    if (!config.demoMode)
      await getRuntimePostgresRepository().recordReadingFeedback(
        id,
        browserReadingOwner(config, browser),
        useful === "yes",
      );
    await memoryReadingStore().save({ ...reading, rated: true });
  }
  return NextResponse.redirect(
    buildPublicRedirectUrl(`/${locale}/before-you-agree/lecture?reading=${id}`),
    { status: 303, headers: { "Cache-Control": "private, no-store" } },
  );
}
