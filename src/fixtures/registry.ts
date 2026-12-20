import { createHash } from "node:crypto";
import {
  ATELIER_TEXTS,
  type AtelierTextId,
} from "@/fixtures/before-you-agree-texts";

export interface FrozenFixtureEntry {
  readonly versionId: string;
  readonly companyName: string;
  readonly companySlug: string;
  readonly sourceUrl: string;
  readonly category: "tos" | "privacy" | "pricing" | "api" | "other";
  readonly observedAtUtc: string;
  readonly isSimulated: true;
  readonly content: string;
  readonly sha256: string;
}

export class FixtureIntegrityError extends Error {
  public readonly code = "FIXTURE_INTEGRITY_ERROR";
  constructor(message: string) {
    super(message);
    this.name = "FixtureIntegrityError";
  }
}

export function computeContentSha256(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

const NORTHSTAR_PRICING_V1 = [
  "Section 4.2, Plan Billing and Unused Credits",
  "All paid workspaces are billed monthly in USD unless a written annual order applies.",
  "The Starter plan is priced at $9 per seat per month and includes 10,000 monthly requests.",
  "Unused monthly request credits roll over for 30 days.",
].join("\n");

const NORTHSTAR_PRICING_V2 = [
  "Section 4.2, Plan Billing and Unused Credits",
  "All paid workspaces are billed monthly in USD unless a written annual order applies.",
  "The Starter plan is priced at $19 per seat per month and includes 10,000 monthly requests.",
  "Unused monthly request credits expire at the end of each billing cycle.",
].join("\n");

/**
 * Single immutable fixture registry with mandatory SHA-256 digests.
 * Uses strictly fictional companies ("Northstar Cloud") so simulated changes
 * are never confused with observed real-company policies.
 */
const NORTHSTAR_FIXTURES: readonly FrozenFixtureEntry[] = Object.freeze([
  Object.freeze({
    versionId: "northstar-pricing-v1",
    companyName: "Northstar Cloud",
    companySlug: "northstar-cloud",
    sourceUrl: "https://northstar-cloud.example/pricing",
    category: "pricing" as const,
    observedAtUtc: "2026-12-04T08:12:00Z",
    isSimulated: true as const,
    content: NORTHSTAR_PRICING_V1,
    sha256: "cc0c1e0136d0cbb55d6320e79cbb4480d53c10f0f0c74930b658194f694b22cb",
  }),
  Object.freeze({
    versionId: "northstar-pricing-v2",
    companyName: "Northstar Cloud",
    companySlug: "northstar-cloud",
    sourceUrl: "https://northstar-cloud.example/pricing",
    category: "pricing" as const,
    observedAtUtc: "2026-12-05T08:14:00Z",
    isSimulated: true as const,
    content: NORTHSTAR_PRICING_V2,
    sha256: "45a2a7a459597bdae047ae2d2bca3f6e836e144cbc93647d50e1b5df772a62de",
  }),
]);

const ATELIER_FIXTURE_META: Record<
  AtelierTextId,
  {
    readonly category: FrozenFixtureEntry["category"];
    readonly sourceUrl: string;
    readonly observedAtUtc: string;
    readonly sha256: string;
  }
> = {
  "atelier-pricing-fr": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/fr/pricing",
    observedAtUtc: "2026-11-03T09:00:00Z",
    sha256: "ee3f78b9dd6be0079a2555612e19f1d1a54ded778c4fd1aacbe9bd7186114bf5",
  },
  "atelier-pricing-en": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/en/pricing",
    observedAtUtc: "2026-11-03T09:00:00Z",
    sha256: "76240cfa78f39cfae55f5b65ba8a2e5b99d28ccea5c8e09ad3051383f1d26e38",
  },
  "atelier-terms-fr-v1": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/fr/terms",
    observedAtUtc: "2026-10-02T09:00:00Z",
    sha256: "ff3aa1fb5f83d02ab9b905824c2f0f712207eee88aa24b050175299b26e85d3c",
  },
  "atelier-terms-fr-v2": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/fr/terms",
    observedAtUtc: "2026-12-16T09:00:00Z",
    sha256: "01ad2bd41bb86b9dab1ea0daf3af403c0634cc6c7a67443fe655b1963974f28e",
  },
  "atelier-terms-en-v1": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/en/terms",
    observedAtUtc: "2026-10-02T09:00:00Z",
    sha256: "cebeb62c5f14c3a39e8fd6e1ba6ebb8d27544ce238bb1831f4587d64ed1242e3",
  },
  "atelier-terms-en-v2": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/en/terms",
    observedAtUtc: "2026-12-16T09:00:00Z",
    sha256: "893788361315168a64fc4d9a16334b557dc86e230d8a46e0c8592e05a914be61",
  },
  "atelier-privacy-fr": {
    category: "privacy",
    sourceUrl: "https://atelier-lumen.example/fr/privacy",
    observedAtUtc: "2026-11-03T09:00:00Z",
    sha256: "babd0c215ae2cdd74b9f6531b691de8e154da1ced525fa135d5403461244f6ac",
  },
  "atelier-privacy-en": {
    category: "privacy",
    sourceUrl: "https://atelier-lumen.example/en/privacy",
    observedAtUtc: "2026-11-03T09:00:00Z",
    sha256: "e36cf2ac3f670fe1194f29c86e80f422f6c22174c2e6286e5d576d5a05e1d0cb",
  },
  "atelier-help-fr": {
    category: "other",
    sourceUrl: "https://atelier-lumen.example/fr/help",
    observedAtUtc: "2026-12-16T09:04:00Z",
    sha256: "b1fc68ab29c3131c8400884e1866ed55186f3d871588cf6847e1bc02d6d1402f",
  },
  "atelier-help-en": {
    category: "other",
    sourceUrl: "https://atelier-lumen.example/en/help",
    observedAtUtc: "2026-12-16T09:04:00Z",
    sha256: "b81104312a25996d2e20a28c4efca184be65b3813d599070b257d8ffe76e44a1",
  },
  "atelier-addendum-fr": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/fr/billing-addendum",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "078ea1346f8e11237a2bc9ae243a5824bc5c10c0b4851ad440f83d63af326f82",
  },
  "atelier-addendum-en": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/en/billing-addendum",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "a193f0ab322636f1955157ecb57269778057560ff7de2b692113c3110fc2b652",
  },
  "atelier-cookies-fr": {
    category: "privacy",
    sourceUrl: "https://atelier-lumen.example/fr/cookies",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "453d972602ab59c41a2335e5a797478792fef8975baabe8cca6ee4b9efb93fd9",
  },
  "atelier-cookies-en": {
    category: "privacy",
    sourceUrl: "https://atelier-lumen.example/en/cookies",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "de3e59b22ad98cd2a275249a46db510b81193897d23d12f0ce2886642e236f3a",
  },
  "atelier-restricted-fr": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/fr/internal-schedule",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "08233a9a72ff39cd855890a6d7c90c33bc5be15c9012f3a3cfa46102d28a1bee",
  },
  "atelier-restricted-en": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/en/internal-schedule",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "f3f32c39c332b824df3b32f2448e4c01317c26fb13efe9f5fa9c3fc9405b8b09",
  },
  "atelier-promo-fr": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/fr/promo",
    observedAtUtc: "2026-05-01T09:00:00Z",
    sha256: "b9a9b6a6441d319c6cdb5817c4df68cf5808176bb20151ed4ee7c74d41912da3",
  },
  "atelier-promo-en": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/en/promo",
    observedAtUtc: "2026-05-01T09:00:00Z",
    sha256: "1488d3c300257e65ecd3cd0eefd0cc159902e4ec3e0b6b265e425e61a3c88514",
  },
  "atelier-status-fr": {
    category: "other",
    sourceUrl: "https://atelier-lumen.example/fr/status",
    observedAtUtc: "2026-12-17T09:00:00Z",
    sha256: "5d91fab835cefcadbe2aebb916c2443dfe0eecb23fc98a116d91992ac0fcb820",
  },
  "atelier-status-en": {
    category: "other",
    sourceUrl: "https://atelier-lumen.example/en/status",
    observedAtUtc: "2026-12-17T09:00:00Z",
    sha256: "fc595012e24a5d38d9d9b2a5c25740365204f7191157a2206ed477abfd9c5ec5",
  },
};

export const IMMUTABLE_FIXTURE_REGISTRY: readonly FrozenFixtureEntry[] =
  Object.freeze([...NORTHSTAR_FIXTURES, ...atelierFixtures()]);

function atelierFixtures(): readonly FrozenFixtureEntry[] {
  return (Object.keys(ATELIER_FIXTURE_META) as AtelierTextId[]).map(
    (versionId) => {
      const meta = ATELIER_FIXTURE_META[versionId];
      return Object.freeze({
        versionId,
        companyName: "Atelier Lumen",
        companySlug: "atelier-lumen",
        sourceUrl: meta.sourceUrl,
        category: meta.category,
        observedAtUtc: meta.observedAtUtc,
        isSimulated: true as const,
        content: ATELIER_TEXTS[versionId],
        sha256: meta.sha256,
      });
    },
  );
}

/**
 * Loads and verifies a fixture entry by versionId from an explicit registry.
 * Rejects unknown versions and tampered content regardless of load order.
 */
export function loadVerifiedFixture(
  versionId: string,
  registry: readonly FrozenFixtureEntry[] = IMMUTABLE_FIXTURE_REGISTRY,
): FrozenFixtureEntry {
  const entry = registry.find((item) => item.versionId === versionId);
  if (!entry) {
    throw new FixtureIntegrityError(`Unknown fixture version: ${versionId}`);
  }
  if (!/^[a-f0-9]{64}$/.test(entry.sha256)) {
    throw new FixtureIntegrityError(
      `Fixture ${versionId} is missing a valid SHA-256 integrity digest.`,
    );
  }
  const actual = computeContentSha256(entry.content);
  if (actual !== entry.sha256) {
    throw new FixtureIntegrityError(
      `SHA-256 mismatch for fixture ${versionId}: expected ${entry.sha256}, computed ${actual}`,
    );
  }
  return entry;
}

export const legalResearchCases = Object.freeze(
  (
    [
      {
        prompt:
          "Puis-je exporter mes dossiers après avoir résilié mon abonnement ?",
        excerpt:
          "À compter de la résiliation, vous disposez de trente jours pour télécharger une copie de vos dossiers.",
        expected: true,
      },
      {
        prompt: "Can I export my project files after leaving the workspace?",
        excerpt:
          "Workspace members can export project files in bulk from their dashboard.",
        expected: false,
      },
      {
        prompt:
          "Combien de temps ai-je pour exporter mes données après la fermeture du compte ?",
        excerpt:
          "Après la clôture de votre compte, vos données seront conservées pendant six mois pour la prévention de la fraude.",
        expected: false,
      },
      {
        prompt: "Will I be able to download my reports after my plan expires?",
        excerpt:
          "Once your subscription ends, all access to report downloads is disabled.",
        expected: true,
      },
      {
        prompt: "Puis-je contester la suspension de mon compte vendeur ?",
        excerpt:
          "Les vendeurs peuvent demander le réexamen d'une suspension dans leur espace professionnel.",
        expected: true,
      },
      {
        prompt: "How can I appeal a suspension of my business account?",
        excerpt:
          "Customers may appeal a refused refund by contacting the merchant. Business accounts may be suspended for repeated violations.",
        expected: false,
      },
      {
        prompt: "Existe-t-il un recours si ma boutique est suspendue ?",
        excerpt:
          "Nous pouvons suspendre une boutique sans préavis. Le vendeur en sera informé par courrier électronique.",
        expected: false,
      },
      {
        prompt:
          "Can my company challenge the suspension of its advertising account?",
        excerpt:
          "Advertisers whose accounts are suspended may dispute the decision by submitting the form linked in the notice.",
        expected: true,
      },
      {
        prompt:
          "Ai-je le droit de revendre mes designs sous forme de modèles modifiables ?",
        excerpt:
          "La licence vous autorise à vendre vos créations sur des objets physiques imprimés.",
        expected: false,
      },
      {
        prompt: "Can I resell a design I made as an editable template?",
        excerpt:
          "You may distribute original designs as editable templates for a fee, provided they contain no stock artwork.",
        expected: true,
      },
      {
        prompt: "Puis-je revendre un design réalisé avec vos illustrations ?",
        excerpt:
          "La revente de toute création contenant nos illustrations est interdite, même après modification.",
        expected: true,
      },
      {
        prompt: "May I sell my own finished designs to clients?",
        excerpt:
          "You must not resell your subscription or transfer your login to a client.",
        expected: false,
      },
      {
        prompt:
          "Les données de mes clients servent-elles à entraîner vos modèles d’IA ?",
        excerpt:
          "Nous utilisons les informations des clients de nos marchands pour calculer des statistiques d’audience.",
        expected: false,
      },
      {
        prompt:
          "Do you train AI models on my customers’ support conversations?",
        excerpt:
          "We never use the conversations between your support agents and their customers to train our AI models.",
        expected: true,
      },
      {
        prompt:
          "Est-ce que les fichiers de mes clients peuvent servir à l’entraînement de l’IA ?",
        excerpt:
          "Avec votre autorisation, les fichiers déposés par vos clients pourront alimenter l’entraînement de nos modèles d’intelligence artificielle.",
        expected: true,
      },
      {
        prompt: "Do you use my clients’ records to train your AI?",
        excerpt:
          "We train our AI with public research papers. Client records are encrypted at rest.",
        expected: false,
      },
    ] satisfies { prompt: string; excerpt: string; expected: boolean }[]
  ).map((entry) => Object.freeze(entry)),
);
if (
  computeContentSha256(JSON.stringify(legalResearchCases)) !==
  "46ba17812e6851764210cce1c52edc929227b690d70bd152d25a58c51eab4624"
)
  throw new FixtureIntegrityError("Legal research case mismatch");

// Scored blind once. Subsequent runs are regression tests.
export const legalTransferCases = Object.freeze(
  (
    [
      {
        prompt:
          "Puis-je exporter mes dossiers après la résiliation de mon abonnement à SanoLys ?",
        text: "Dès la résiliation de l’abonnement, SanoLys bloque tout téléchargement des dossiers du cabinet.",
        expected: true,
      },
      {
        prompt:
          "Puis-je revendre mes designs sous forme de modèles modifiables sur Atelier Tamba ?",
        text: "Atelier Tamba interdit de revendre vos créations sous forme de modèles modifiables si elles contiennent une illustration de sa bibliothèque.",
        expected: true,
      },
      {
        prompt:
          "Chez KivaraPay, puis-je demander l’annulation d’un transfert Mobile Money envoyé au mauvais numéro au Cameroun ?",
        text: "KivaraPay permet à l’expéditeur de demander l’annulation d’un transfert Mobile Money vers un mauvais numéro tant que le bénéficiaire n’a pas retiré les fonds.",
        expected: true,
      },
      {
        prompt:
          "KivuCabinet entraîne-t-il ses modèles d’IA avec les fichiers de mes clients ?",
        text: "KivuCabinet utilise des jeux de données publics pour entraîner ses modèles d’IA. Les fichiers de vos clients sont stockés dans un espace sécurisé.",
        expected: false,
      },
      {
        prompt:
          "Can I reverse a transfer sent to the wrong recipient with NuruPouch in Kenya?",
        text: "NuruPouch cannot reverse a transfer to the wrong recipient once the money has been collected.",
        expected: true,
      },
      {
        prompt:
          "Les données de mes clients servent-elles à entraîner les modèles d’IA de SahelBureau ?",
        text: "SahelBureau n’utilise jamais les données des clients de votre entreprise pour entraîner ses modèles d’intelligence artificielle.",
        expected: true,
      },
      {
        prompt: "Will Tramova drivers be able to appeal an account suspension?",
        text: "Drivers whose accounts have been suspended by Tramova can request a review by responding to the suspension notice.",
        expected: true,
      },
      {
        prompt:
          "Puis-je vendre en ligne les illustrations que j’ai créées avec LumaTissage ?",
        text: "LumaTissage vous laisse la propriété de vos illustrations. Il est interdit de vendre ou de céder votre abonnement à une autre personne.",
        expected: false,
      },
      {
        prompt:
          "Can I resell my designs as editable templates on PebbleStencil?",
        text: "PebbleStencil allows designers to sell printed copies of their designs and to share editable templates with their internal team.",
        expected: false,
      },
      {
        prompt:
          "Can KoraQuill reverse an airtime purchase made for the wrong number in Ghana?",
        text: "KoraQuill permits reversal of wallet-to-wallet cash transfers sent to a wrong number. Airtime purchases are listed in a separate statement.",
        expected: false,
      },
      {
        prompt:
          "How long after cancelling my CloudWicker plan can I export my projects?",
        text: "You can export projects at any time while your CloudWicker plan is active. Invoices remain downloadable for six months after cancellation.",
        expected: false,
      },
      {
        prompt:
          "Does LarkParcel train its AI models on my customers’ delivery records?",
        text: "LarkParcel uses your customers’ delivery records to train its AI models only if you explicitly opt in.",
        expected: true,
      },
      {
        prompt:
          "Le service NgaluPro me donne-t-il un recours si mon compte professionnel est suspendu ?",
        text: "NgaluPro peut suspendre un compte professionnel pour défaut de paiement. Une entreprise peut contester une facture dans les dix jours.",
        expected: false,
      },
      {
        prompt: "May I sell a design I made in InkRill on printed posters?",
        text: "InkRill allows the sale of your original designs on printed posters if you own all the graphics used.",
        expected: true,
      },
      {
        prompt:
          "Can I download payroll reports after my DuneRoster subscription expires?",
        text: "Once your subscription expires, DuneRoster gives you a read-only window of 15 days to download your payroll reports.",
        expected: true,
      },
      {
        prompt:
          "À Dakar, comment annuler un transfert envoyé au mauvais numéro avec Faalori ?",
        text: "Faalori permet d’annuler un paiement marchand en double. Pour éviter un transfert au mauvais numéro, vérifiez le nom affiché avant de valider.",
        expected: false,
      },
      {
        prompt: "As a host, can I appeal my listing suspension on HutSail?",
        text: "HutSail guests may appeal a suspension of their traveller account. Hosts receive a notice when their listing is suspended.",
        expected: false,
      },
      {
        prompt:
          "Comment contester la suspension de ma boutique sur Marché Louta ?",
        text: "Si Marché Louta suspend votre boutique, vous pouvez contester cette décision dans le centre vendeur, rubrique Mes recours.",
        expected: true,
      },
      {
        prompt:
          "Does AcaciaRelay use my customers’ support messages to train its AI?",
        text: "AcaciaRelay uses customer messages to train support staff. Our AI assistant generates suggested replies during support sessions.",
        expected: false,
      },
      {
        prompt:
          "Est-ce que je peux encore récupérer une copie de mes fichiers après la fermeture de mon compte MboloDrive ?",
        text: "MboloDrive conserve une copie de sauvegarde des fichiers pendant trente jours après la fermeture du compte pour respecter ses obligations comptables.",
        expected: false,
      },
    ] satisfies { prompt: string; text: string; expected: boolean }[]
  ).map((entry) => Object.freeze(entry)),
);
if (
  computeContentSha256(JSON.stringify(legalTransferCases)) !==
  "02f454ec214b1b3a67394abce0bc9f2e3e4abbde5c6822a64fb5ed31db023af1"
)
  throw new FixtureIntegrityError("Legal transfer cases changed");
