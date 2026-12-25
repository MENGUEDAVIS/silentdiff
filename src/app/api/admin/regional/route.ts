import {
  reviewRegulation,
  discoveryBlocked,
} from "@/application/reading-context";
import { requireAdmin } from "@/application/admin";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { cameroon } from "@/data/cameroon";
import { z } from "zod";

const schema = z.strictObject({
  id: z.string().refine((id) => cameroon.some((c) => c.id === id)),
  enabled: z.boolean(),
});
export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (
    !auth ||
    auth.config.demoMode ||
    request.headers.get("origin") !== auth.config.appBaseUrl
  )
    return new Response(null, { status: 403 });
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  const repo = getRuntimePostgresRepository();
  if (
    input.data.enabled &&
    (!auth.config.contextDevApiKey ||
      !auth.config.flags.enableBeforeYouAgree ||
      (await repo.getInstanceSettings()).killSwitchActive)
  )
    return new Response(null, { status: 409 });
  await repo.library.setRegional(input.data.id, input.data.enabled);
  return new Response(null, { status: 204 });
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (
    !auth ||
    auth.config.demoMode ||
    request.headers.get("origin") !== auth.config.appBaseUrl
  )
    return new Response(null, { status: 403 });
  const input = z
    .strictObject({ ref: z.enum(["complaints", "payments"]) })
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  const ledger = getRuntimePostgresRepository();
  const apiKey = auth.config.contextDevApiKey;
  if (
    !apiKey ||
    !auth.config.flags.enableBeforeYouAgree ||
    (await ledger.getInstanceSettings()).killSwitchActive
  )
    return new Response(null, { status: 409 });
  try {
    return Response.json(
      await reviewRegulation(
        {
          apiKey,
          ledger,
          library: true,
          now: () => new Date(),
          question: "overview",
        },
        input.data.ref,
      ),
    );
  } catch (error) {
    return new Response(null, { status: discoveryBlocked(error) ? 429 : 502 });
  }
}

const note = z
  .string()
  .trim()
  .min(12)
  .max(500)
  .regex(/^[^<>@\p{Cc}]+$/u);
const review = z.strictObject({
  id: z.string(),
  changed: z.iso.datetime(),
  fr: note,
  en: note,
  confirmed: z.literal(true),
});
export async function PUT(request: Request) {
  const auth = await requireAdmin(request);
  if (
    !auth ||
    auth.config.demoMode ||
    request.headers.get("origin") !== auth.config.appBaseUrl
  )
    return new Response(null, { status: 403 });
  const input = review.safeParse(await request.json().catch(() => null));
  const source = cameroon.find((c) => c.id === input.data?.id);
  if (!input.success || !source) return new Response(null, { status: 400 });
  if (!auth.config.flags.enableBeforeYouAgree || !auth.config.contextDevApiKey)
    return new Response(null, { status: 409 });
  const ok = await getRuntimePostgresRepository().library.alerts.publish(
    { ...input.data, url: source.url },
    auth.profile.id,
  );
  return new Response(null, { status: ok ? 204 : 409 });
}
