import { createHmac } from "node:crypto";
import { z } from "zod";
import { requestSession, sessionCookie } from "@/application/request-session";
import { readBoundedBody } from "@/application/webhook-body";
import { footprintCatalogue } from "@/application/footprint";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

const allowed = new Set(footprintCatalogue("en").map((s) => s.id));
const change = z.strictObject({
  revision: z.uuid().nullable(),
  confirmed: z.literal(true),
  products: z
    .array(z.string().refine((id) => allowed.has(id)))
    .min(1)
    .max(allowed.size)
    .refine((ids) => new Set(ids).size === ids.length),
});
const headers = { "Cache-Control": "private, no-store" };
const error = (status: number) => new Response(null, { status, headers });
async function handle(request: Request) {
  const config = loadConfig();
  const site = request.headers.get("sec-fetch-site");
  if (
    config.demoMode ||
    request.headers.get("origin") !== config.appBaseUrl ||
    (site && site !== "same-origin")
  )
    return error(403);
  const session = await requestSession(config, { request, checkAccount: true });
  const cookie = await sessionCookie(request);
  if (session?.role !== "user" || !cookie) return error(401);
  const store = getRuntimePostgresRepository().footprints;
  const owner = session.userId;
  // Keep a tab opened before an account switch from writing to the new session.
  const binding = createHmac("sha256", config.sessionSecret)
    .update("footprint:" + cookie)
    .digest("hex");
  if (request.method === "POST")
    return Response.json(
      { binding, saved: await store.get(owner) },
      { headers },
    );
  if (request.headers.get("x-footprint-session") !== binding) return error(409);
  if (request.method === "DELETE") {
    const expected = z.uuid().safeParse(request.headers.get("if-match"));
    if (!expected.success) return error(400);
    return (await store.remove(owner, expected.data))
      ? new Response(null, { status: 204, headers })
      : error(409);
  }
  const raw = await readBoundedBody(request, 16384);
  if (!raw) return error(413);
  let input: unknown;
  try {
    input = JSON.parse(raw.toString("utf8"));
  } catch {
    return error(400);
  }
  const result = change.safeParse(input);
  if (!result.success) return error(400);
  const saved = await store.save(
    owner,
    result.data.revision,
    result.data.products,
  );
  return saved ? Response.json({ binding, saved }, { headers }) : error(409);
}
export { handle as POST, handle as PUT, handle as DELETE };
