import { notFound } from "next/navigation";
import {
  ObservatoryPage,
  observatoryMetadata,
} from "@/components/ObservatoryPage";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ alert?: string | string[] }>;
};
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: Pick<Props, "params">) {
  if ((await params).locale !== "en") notFound();
  return observatoryMetadata("en");
}
export default async function Page({ params, searchParams }: Props) {
  if ((await params).locale !== "en") notFound();
  return <ObservatoryPage locale="en" alert={(await searchParams).alert} />;
}
