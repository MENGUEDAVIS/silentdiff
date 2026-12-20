import { NextResponse } from "next/server";
import { z } from "zod";
import { readCookieFromRequest } from "@/application/auth";
import { requestSession } from "@/application/request-session";
import { buildPublicRedirectUrl } from "@/application/http";
import { visibleReading } from "@/application/supplied-reading";
import { savedAnswers, snapshot } from "@/application/saved-answers";
import { loadConfig } from "@/config";
export async function POST(request: Request) {
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree)
    return new NextResponse(null, { status: 404 });
  if (request.headers.get("origin") !== config.appBaseUrl)
    return new NextResponse(null, { status: 403 });
  const session = await requestSession(config, { request, checkAccount: true });
  if (session?.role !== "user") return new NextResponse(null, { status: 401 });
  const body = await request.formData().catch(() => null);
  const locale = body?.get("locale") === "fr" ? "fr" : "en";
  const id = z.uuid().safeParse(body?.get("id")).data;
  const browser = z
    .uuid()
    .safeParse(readCookieFromRequest(request, "sd_bya")).data;
  const archive = savedAnswers(config, session.userId, browser);
  const back = (suffix = "") =>
    NextResponse.redirect(
      buildPublicRedirectUrl(
        "/" + locale + "/app?tab=before-you-agree" + suffix,
      ),
      { status: 303, headers: { "Cache-Control": "private, no-store" } },
    );
  if (!id) return back();
  if (body?.get("action") === "remove") {
    await archive.remove(id);
    return back();
  }
  if (!browser || body?.get("action") !== "save") return back();
  const reading = await visibleReading(config, browser, id, session.userId);
  const answer = reading && snapshot(reading, locale);
  if (!answer)
    return NextResponse.redirect(
      buildPublicRedirectUrl(
        "/" + locale + "/before-you-agree/lecture?reading=" + id,
      ),
      303,
    );
  await archive.save(answer);
  return back("&saved=" + id);
}
