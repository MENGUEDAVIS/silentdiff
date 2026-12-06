import { loadConfig } from "@/config";
import { PUBLIC_CATALOGUE_COMPANIES, type PublicCatalogueCompany } from "@/data/catalogue";
import { validateAndNormalizePublicUrl } from "@/domain/url";

export interface RuntimeAdminSettings {
  monthlyCreditCap: number;
  maxActiveMonitors: number;
  killSwitchActive: boolean;
}

export interface LiveSubscription {
  id: string;
  ownerUserId: string;
  companyName: string;
  domain: string;
  documentTitle: string;
  sourceUrl: string;
  status: "active" | "expiring" | "paused" | "cancelled";
  expiresAt: string;
  lastCheckedAt: string;
}

interface GlobalRuntimeStore {
  settings: RuntimeAdminSettings;
  subscriptions: LiveSubscription[];
  companies: PublicCatalogueCompany[];
}

declare global {
  var __silentdiffStore: GlobalRuntimeStore | undefined;
}

function getStore(): GlobalRuntimeStore {
  if (!globalThis.__silentdiffStore) {
    const cfg = loadConfig();
    globalThis.__silentdiffStore = {
      settings: {
        monthlyCreditCap: cfg.contextDevMonthlyCreditCap,
        maxActiveMonitors: cfg.contextDevMaxActiveMonitors,
        killSwitchActive: cfg.flags.enableGlobalKillSwitch,
      },
      companies: [...PUBLIC_CATALOGUE_COMPANIES],
      subscriptions: [
        {
          id: "sub_1",
          ownerUserId: "usr_owner",
          companyName: "Stripe",
          domain: "stripe.com",
          documentTitle: "Stripe Pricing & Fees",
          sourceUrl: "https://stripe.com/pricing",
          status: "active",
          expiresAt: "2027-01-05",
          lastCheckedAt: "2026-12-06 06:00 UTC",
        },
        {
          id: "sub_2",
          ownerUserId: "usr_owner",
          companyName: "GitHub",
          domain: "github.com",
          documentTitle: "GitHub Terms of Service",
          sourceUrl: "https://docs.github.com/site-policy/github-terms/github-terms-of-service",
          status: "expiring",
          expiresAt: "2026-12-09",
          lastCheckedAt: "2026-12-06 05:30 UTC",
        },
      ],
    };
  }
  return globalThis.__silentdiffStore;
}

export function getAdminSettings(): RuntimeAdminSettings {
  return { ...getStore().settings };
}

export function updateAdminSettings(
  patch: Partial<RuntimeAdminSettings>,
): RuntimeAdminSettings {
  const store = getStore();
  if (typeof patch.monthlyCreditCap === "number" && patch.monthlyCreditCap >= 0) {
    store.settings.monthlyCreditCap = Math.floor(patch.monthlyCreditCap);
  }
  if (typeof patch.maxActiveMonitors === "number" && patch.maxActiveMonitors >= 1) {
    store.settings.maxActiveMonitors = Math.floor(patch.maxActiveMonitors);
  }
  if (typeof patch.killSwitchActive === "boolean") {
    store.settings.killSwitchActive = patch.killSwitchActive;
  }
  return { ...store.settings };
}

export function listAllCompanies(): readonly PublicCatalogueCompany[] {
  return getStore().companies;
}

export function addCatalogueSource(params: {
  name: string;
  domain: string;
  documentTitle: string;
  sourceUrl: string;
  category: "tos" | "privacy" | "pricing" | "api";
}): PublicCatalogueCompany {
  const validated = validateAndNormalizePublicUrl(params.sourceUrl);
  const store = getStore();
  const slug = params.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const entry: PublicCatalogueCompany = {
    slug,
    name: params.name.trim(),
    domain: params.domain.trim().toLowerCase(),
    logoUrl: "/logo.png",
    invertInDark: false,
    documents: [
      {
        id: `${slug}-${params.category}-${Date.now()}`,
        title: params.documentTitle.trim(),
        category: params.category,
        officialUrl: validated.canonicalUrl,
        description: `${params.name} verified official source.`,
        locale: "en",
        region: "Global",
        alreadyMonitored: true,
        verifiedBy: "curated_catalogue",
      },
    ],
  };
  store.companies = [entry, ...store.companies];
  return entry;
}

export function listUserSubscriptions(userId: string): LiveSubscription[] {
  return getStore().subscriptions.filter(
    (s) => s.ownerUserId === userId && s.status !== "cancelled",
  );
}

export function addUserSubscription(params: {
  userId: string;
  companyName: string;
  domain: string;
  documentTitle: string;
  sourceUrl: string;
}): LiveSubscription {
  const store = getStore();
  if (store.settings.killSwitchActive) {
    throw new Error("Global kill switch is active. New subscriptions are temporarily paused by administrator.");
  }
  const validated = validateAndNormalizePublicUrl(params.sourceUrl);
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const sub: LiveSubscription = {
    id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ownerUserId: params.userId,
    companyName: params.companyName,
    domain: params.domain,
    documentTitle: params.documentTitle,
    sourceUrl: validated.canonicalUrl,
    status: "active",
    expiresAt: expires,
    lastCheckedAt: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
  };
  store.subscriptions = [sub, ...store.subscriptions];
  return sub;
}

export function mutateUserSubscription(params: {
  id: string;
  userId: string;
  action: "renew" | "cancel" | "toggle_pause";
}): LiveSubscription | null {
  const store = getStore();
  const target = store.subscriptions.find(
    (s) => s.id === params.id && s.ownerUserId === params.userId,
  );
  if (!target) return null;
  if (params.action === "renew") {
    target.status = "active";
    target.expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
  } else if (params.action === "cancel") {
    target.status = "cancelled";
  } else if (params.action === "toggle_pause") {
    target.status = target.status === "paused" ? "active" : "paused";
  }
  return { ...target };
}
