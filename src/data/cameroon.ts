import { mobileMoneySources as sources } from "./mobile-money";

export const cameroon = [
  { id: "orange", name: "Orange · Max it", url: sources.maxIt },
  { id: "om", name: "Orange Money · CG 2026", url: sources.termsFr },
  { id: "card", name: "Orange Money · Mastercard", url: sources.card },
  {
    id: "mtn",
    name: "MTN Cameroon",
    url: "https://mtn.cm/fr/subscriber-terms-and-conditions/",
  },
  { id: "momo", name: "MTN MoMo", url: sources.momo },
  {
    id: "camtel",
    name: "CAMTEL · FiberConnect",
    url: "https://fiberconnect.camtel.cm/",
  },
] as const;
export function inCameroon(country: string, autoCM = false) {
  return country ? country === "CM" : autoCM;
}
export type Coverage = {
  url: string;
  published?: boolean;
  excerpts?: { kind: string; text: string }[];
  checked: string | null;
  changed: string | null;
  paused: boolean;
  failed: boolean;
};
