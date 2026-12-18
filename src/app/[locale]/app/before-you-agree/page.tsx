import { beforeYouAgreeEnabled } from "@/config";
import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/i18n/messages";

export const dynamic = "force-dynamic";

export default async function PrivateReadingRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string; reading?: string }>;
}) {
  if (!beforeYouAgreeEnabled()) notFound();
  const { locale } = await params;
  const safe = isLocale(locale) ? locale : "en";
  const query = await searchParams;
  const target = new URLSearchParams();
  if (query.status === "limited" || query.status === "invalid_url") {
    target.set("status", query.status);
  }
  if (
    typeof query.reading === "string" &&
    /^[0-9a-f-]{36}$/.test(query.reading)
  ) {
    target.set("reading", query.reading);
  }
  const suffix = target.size ? `?${target}` : "";
  redirect(`/${safe}/before-you-agree/lecture${suffix}`);
}
