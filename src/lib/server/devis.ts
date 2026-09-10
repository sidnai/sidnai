/**
 * Construction et versionnage des devis.
 *
 * PRINCIPE DE VERSIONNAGE : une version de devis embarque un SNAPSHOT complet
 * (prix, aides, références, caractéristiques, options, textes, remises,
 * conditions). Si l'administrateur modifie un tarif demain, un devis créé
 * aujourd'hui ne change pas rétroactivement — le PDF est régénéré à
 * l'identique depuis le snapshot, jamais depuis les barèmes courants.
 */

import { prisma } from '@/lib/db';
import type { PaymentMethod, Prisma, SystemType } from '@prisma/client';
import { calculateAids, type AidCalculationResult } from '@/lib/engines/aids';
import { calculatePricing, type PricingResult } from '@/lib/engines/pricing';
import { buildFinancialBlock, type FinancialBlock } from '@/lib/engines/financial';
import { runQuoteChecks, type QuoteCheckReport } from '@/lib/engines/quote-checks';
import type { EngineWarning } from '@/lib/engines/types';
import {
  loadAidSchemes,
  loadDiscount,
  loadPriceRules,
  loadProducts,
  loadTexts,
  loadUnvalidatedTexts,
} from './snapshots';
import { getCrmSettings, type CrmSettings } from './settings';
import { genererNumeroDevis, type OpportuniteComplete } from './opportunites';

/** Configuration commerciale retenue par le commercial. */
export interface ConfigurationDevis {
  /** Références produit sélectionnées (le commercial peut modifier la proposition). */
  selectedProductIds: string[];
  /** Air/Air mono-split : code de la règle tarifaire retenue. */
  monoSplitPriceCode: string | null;
  selectedOptionCodes: string[];
  paymentMethod: PaymentMethod | null;
  paymentNote: string | null;
}

export const CONFIGURATION_VIDE: ConfigurationDevis = {
  selectedProductIds: [],
  monoSplitPriceCode: null,
  selectedOptionCodes: [],
  paymentMethod: null,
  paymentNote: null,
};

export function lireConfiguration(snapshot: Prisma.JsonValue | null): ConfigurationDevis {
  const config = (snapshot as { config?: Partial<ConfigurationDevis> } | null)?.config;
  if (!config) return { ...CONFIGURATION_VIDE };
  return {
    selectedProductIds: Array.isArray(config.selectedProductIds) ? config.selectedProductIds : [],
    monoSplitPriceCode: config.monoSplitPriceCode ?? null,
    selectedOptionCodes: Array.isArray(config.selectedOptionCodes) ? config.selectedOptionCodes : [],
    paymentMethod: config.paymentMethod ?? null,
    paymentNote: config.paymentNote ?? null,
  };
}

export interface LigneDevis {
  kind: 'MATERIEL' | 'PRESTATION' | 'OPTION' | 'ACCESSOIRE' | 'SERVICE';
  label: string;
  description: string | null;
  productId: string | null;
  reference: string | null;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  includedInBase: boolean;
  position: number;
}

export interface DevisCalcule {
  systemType: SystemType;
  configuration: ConfigurationDevis;
  pricing: PricingResult;
  /** Règles tarifaires actives, exposées pour les écrans de sélection. */
  priceRules: Awaited<ReturnType<typeof loadPriceRules>>;
  aids: AidCalculationResult | null;
  financial: FinancialBlock | null;
  lignes: LigneDevis[];
  produits: Awaited<ReturnType<typeof loadProducts>>;
  produitsRetenus: Awaited<ReturnType<typeof loadProducts>>;
  checks: QuoteCheckReport;
  warnings: EngineWarning[];
  settings: CrmSettings;
  textes: Map<string, string>;
  textesNonValides: string[];
  issuedAt: Date;
  snapshot: Prisma.InputJsonValue;
}

const FAMILLES_PAR_SYSTEME: Record<SystemType, string[]> = {
  AIR_EAU: ['PAC_AIR_EAU_GROUPE_EXTERIEUR', 'PAC_AIR_EAU_UNITE_INTERIEURE', 'BALLON', 'ACCESSOIRE'],
  AIR_AIR: [
    'PAC_AIR_AIR_MONOSPLIT',
    'PAC_AIR_AIR_GROUPE_EXTERIEUR',
    'PAC_AIR_AIR_UNITE_INTERIEURE',
    'ACCESSOIRE',
  ],
};

/**
 * Rejoue l'intégralité des moteurs pour une configuration donnée.
 * Fonction centrale : les écrans Solution, Prix, Devis et Signature en
 * dépendent tous, ce qui garantit qu'ils affichent exactement la même chose.
 */
export async function calculerDevis(
  opportunite: OpportuniteComplete,
  configuration: ConfigurationDevis,
  issuedAt: Date = new Date(),
): Promise<DevisCalcule> {
  const systemType = opportunite.systemType ?? 'AIR_EAU';

  const [settings, priceRules, discount, schemes, produits, textes, textesNonValides] = await Promise.all([
    getCrmSettings(),
    loadPriceRules(issuedAt),
    loadDiscount(systemType, issuedAt),
    loadAidSchemes(systemType, issuedAt),
    loadProducts(FAMILLES_PAR_SYSTEME[systemType]),
    loadTexts(issuedAt),
    loadUnvalidatedTexts(),
  ]);

  const produitsRetenus = produits.filter((p) => configuration.selectedProductIds.includes(p.id));
  const splitCount = systemType === 'AIR_AIR' ? (opportunite.visit?.rooms.length ?? 0) : null;

  const pricing = calculatePricing({
    systemType,
    heatedAreaM2: opportunite.property.heatedAreaM2,
    powerSupply: opportunite.property.electrical?.powerSupply ?? null,
    splitCount,
    monoSplitPriceCode: configuration.monoSplitPriceCode,
    selectedOptionCodes: configuration.selectedOptionCodes,
    priceRules,
  });

  const household = opportunite.customer.household;
  const aids = household
    ? calculateAids({
        household: {
          peopleCount: household.peopleCount,
          taxableIncomeCents: household.taxableIncomeCents,
          ileDeFrance: household.ileDeFrance,
        },
        systemType,
        heatedAreaM2: opportunite.property.heatedAreaM2,
        includesThermodynamicTank:
          configuration.selectedOptionCodes.includes('AIR_EAU_OPT_BALLON_THERMO') ||
          opportunite.property.domesticHotWater === 'BALLON_THERMODYNAMIQUE',
        incomeThresholdScheme: schemes.incomeThresholds,
        mprScheme: schemes.mpr,
        ceeScheme: schemes.cee,
      })
    : null;

  const financial =
    pricing.baseLine !== null
      ? buildFinancialBlock({
          salePriceCents: pricing.salePriceCents,
          discount,
          mprAmountCents: aids?.mprAmountCents ?? 0,
          ceeAmountCents: aids?.ceeAmountCents ?? 0,
          issuedAt,
          quoteValidityDays: settings.quoteValidityDays,
        })
      : null;

  const lignes = construireLignes(pricing, produitsRetenus, textes);

  const sizing = opportunite.sizings[0] ?? null;
  const referencesRequisesEnTri = produitsRetenus.some((p) => p.powerSupply === 'TRIPHASE')
    ? ('TRIPHASE' as const)
    : produitsRetenus.some((p) => p.powerSupply === 'MONOPHASE')
      ? ('MONOPHASE' as const)
      : null;

  const warnings: EngineWarning[] = [
    ...pricing.warnings,
    ...(aids?.warnings ?? []),
    ...(financial?.warnings ?? []),
  ];

  const checks = runQuoteChecks({
    systemType: opportunite.systemType,
    customer: {
      firstName: opportunite.customer.firstName,
      lastName: opportunite.customer.lastName,
      phone: opportunite.customer.phone,
    },
    siteAddress: {
      addressLine1: opportunite.property.addressLine1,
      postalCode: opportunite.property.postalCode,
      city: opportunite.property.city,
    },
    productReferences: produitsRetenus.map((p) => ({
      reference: p.commercialRef,
      label: p.commercialRef,
      existsInCatalog: true,
    })),
    powerSupply: opportunite.property.electrical?.powerSupply ?? null,
    requiredPowerSupply: referencesRequisesEnTri,
    pricing: {
      salePriceCents: pricing.salePriceCents,
      hasBase: pricing.baseLine !== null,
      blocking: pricing.blocking,
    },
    aids: {
      computed: aids !== null,
      mprSchemeActive: schemes.mpr !== null,
      ceeSchemeActive: schemes.cee !== null,
      mprAmountCents: aids?.mprAmountCents ?? 0,
      ceeAmountCents: aids?.ceeAmountCents ?? 0,
      blocking: aids?.blocking ?? true,
    },
    financial: financial ?? {
      catalogPriceCents: 0,
      discountAmountCents: 0,
      priceAfterDiscountCents: 0,
      remainingCostCents: 0,
      quoteExpiresAt: issuedAt,
      discountExpiresAt: null,
    },
    sizing: { performed: sizing !== null, status: sizing?.status ?? null },
    engineWarnings: warnings,
    paymentMethod: configuration.paymentMethod,
    cashPaymentLimitCents: settings.cashPaymentLimitCents,
    unvalidatedTexts: textesNonValides,
    referenceDate: issuedAt,
  });

  // Snapshot intégral : tout ce qui est nécessaire pour régénérer le PDF à
  // l'identique dans dix ans, sans dépendre des barèmes courants.
  const snapshot = {
    config: configuration,
    emisLe: issuedAt.toISOString(),
    entreprise: settings.company,
    reglesTarifaires: priceRules.filter(
      (r) =>
        r.code === pricing.baseLine?.code ||
        configuration.selectedOptionCodes.includes(r.code),
    ),
    remise: discount,
    baremes: {
      plafonds: schemes.incomeThresholds,
      mpr: schemes.mpr,
      cee: schemes.cee,
    },
    profil: aids?.profile ?? null,
    foyer: household
      ? { peopleCount: household.peopleCount, ileDeFrance: household.ileDeFrance }
      : null,
    produits: produitsRetenus.map((p) => ({
      id: p.id,
      brand: p.brand,
      range: p.range,
      model: p.model,
      commercialRef: p.commercialRef,
      articleCode: p.articleCode,
      heatingPowerW: p.heatingPowerW,
      coolingPowerW: p.coolingPowerW,
      powerSupply: p.powerSupply,
      refrigerant: p.refrigerant,
      maxIndoorUnits: p.maxIndoorUnits,
      sourceDocument: p.sourceDocument,
      sourceVersion: p.sourceVersion,
    })),
    dimensionnement: sizing
      ? {
          id: sizing.id,
          status: sizing.status,
          method: sizing.method,
          heatLossW: sizing.heatLossW,
          requiredPowerW: sizing.requiredPowerW,
          assumptions: sizing.assumptions,
        }
      : null,
    textes: Object.fromEntries(textes),
    parametres: {
      quoteValidityDays: settings.quoteValidityDays,
      cashPaymentLimitCents: settings.cashPaymentLimitCents,
      warranty10yEnabled: settings.warranty10yEnabled,
      vatRateBps: settings.vatRateBps,
    },
    alertes: warnings,
  } satisfies Record<string, unknown>;

  return {
    systemType,
    configuration,
    pricing,
    priceRules,
    aids,
    financial,
    lignes,
    produits,
    produitsRetenus,
    checks,
    warnings,
    settings,
    textes,
    textesNonValides,
    issuedAt,
    snapshot: snapshot as unknown as Prisma.InputJsonValue,
  };
}

/** Compose les lignes du devis : matériel, prestations incluses, options. */
function construireLignes(
  pricing: PricingResult,
  produits: Awaited<ReturnType<typeof loadProducts>>,
  textes: Map<string, string>,
): LigneDevis[] {
  const lignes: LigneDevis[] = [];
  let position = 0;

  if (pricing.baseLine) {
    lignes.push({
      kind: 'MATERIEL',
      label: pricing.baseLine.label,
      description: null,
      productId: null,
      reference: null,
      quantity: 1,
      unitPriceCents: pricing.baseLine.unitPriceCents,
      totalCents: pricing.baseLine.totalCents,
      includedInBase: false,
      position: position++,
    });
  }

  // Références exactes issues de la base produits — jamais un texte libre.
  for (const produit of produits) {
    lignes.push({
      kind: 'MATERIEL',
      label: `${produit.brand} ${produit.range} — ${produit.model}`,
      description: [
        produit.heatingPowerW ? `Puissance ${produit.heatingPowerW / 1000} kW` : null,
        produit.powerSupply === 'TRIPHASE' ? 'Triphasé 400 V' : produit.powerSupply === 'MONOPHASE' ? 'Monophasé 230 V' : null,
        produit.refrigerant ? `Fluide ${produit.refrigerant}` : null,
        produit.articleCode ? `Code article ${produit.articleCode}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      productId: produit.id,
      reference: produit.commercialRef,
      quantity: 1,
      unitPriceCents: 0,
      totalCents: 0,
      includedInBase: true,
      position: position++,
    });
  }

  // Prestations incluses dans le prix (texte administrable).
  const prestations = textes.get('PRESTATIONS_INCLUSES');
  if (prestations) {
    for (const ligne of prestations.split('\n').filter((l) => l.trim())) {
      lignes.push({
        kind: 'PRESTATION',
        label: ligne.trim(),
        description: null,
        productId: null,
        reference: null,
        quantity: 1,
        unitPriceCents: 0,
        totalCents: 0,
        includedInBase: true,
        position: position++,
      });
    }
  }

  for (const option of pricing.optionLines) {
    lignes.push({
      kind: 'OPTION',
      label: option.label,
      description: null,
      productId: null,
      reference: null,
      quantity: option.quantity,
      unitPriceCents: option.unitPriceCents,
      totalCents: option.totalCents,
      includedInBase: false,
      position: position++,
    });
  }

  for (const service of pricing.excludedLines) {
    lignes.push({
      kind: 'SERVICE',
      label: service.label,
      description: 'Service annuel, hors prix du projet.',
      productId: null,
      reference: null,
      quantity: service.quantity,
      unitPriceCents: service.unitPriceCents,
      totalCents: service.totalCents,
      includedInBase: false,
      position: position++,
    });
  }

  return lignes;
}

/**
 * Enregistre la configuration courante dans une version BROUILLON,
 * ou en crée une. Une version verrouillée n'est jamais modifiée.
 */
export async function enregistrerBrouillon(
  opportunite: OpportuniteComplete,
  configuration: ConfigurationDevis,
): Promise<string> {
  const calcul = await calculerDevis(opportunite, configuration);

  let quote = opportunite.quotes[0] ?? null;
  if (!quote) {
    const number = await genererNumeroDevis();
    quote = await prisma.quote.create({
      data: { number, opportunityId: opportunite.id, status: 'BROUILLON' },
      include: { versions: { include: { lines: true, signature: true } } },
    });
  }

  const derniere = await prisma.quoteVersion.findFirst({
    where: { quoteId: quote.id },
    orderBy: { versionNumber: 'desc' },
  });

  const donnees = {
    systemType: calcul.systemType,
    expiresAt: calcul.financial?.quoteExpiresAt ?? calcul.issuedAt,
    discountExpiresAt: calcul.financial?.discountExpiresAt ?? null,
    catalogPriceCents: calcul.financial?.catalogPriceCents ?? 0,
    discountLabel: calcul.financial?.discountLabel ?? null,
    discountAmountCents: calcul.financial?.discountAmountCents ?? 0,
    priceAfterDiscountCents: calcul.financial?.priceAfterDiscountCents ?? 0,
    mprAmountCents: calcul.aids?.mprAmountCents ?? 0,
    ceeAmountCents: calcul.aids?.ceeAmountCents ?? 0,
    remainingCostCents: calcul.financial?.remainingCostCents ?? 0,
    paymentMethod: configuration.paymentMethod,
    paymentNote: configuration.paymentNote,
    snapshot: calcul.snapshot,
    checks: calcul.checks as unknown as Prisma.InputJsonValue,
    warnings: calcul.warnings as unknown as Prisma.InputJsonValue,
  };

  // Tant que la version courante est un brouillon non verrouillé, on la met
  // à jour. Dès qu'elle est verrouillée (devis émis ou signé), on en crée une
  // nouvelle : le devis signé n'est jamais modifié silencieusement.
  if (derniere && !derniere.locked) {
    await prisma.$transaction([
      prisma.quoteLine.deleteMany({ where: { versionId: derniere.id } }),
      prisma.quoteVersion.update({ where: { id: derniere.id }, data: donnees }),
      prisma.quoteLine.createMany({
        data: calcul.lignes.map((ligne) => ({ ...ligne, versionId: derniere.id })),
      }),
      prisma.quote.update({ where: { id: quote.id }, data: { currentVersionId: derniere.id } }),
    ]);
    return derniere.id;
  }

  const version = await prisma.quoteVersion.create({
    data: {
      quoteId: quote.id,
      versionNumber: (derniere?.versionNumber ?? 0) + 1,
      supersedesId: derniere?.id ?? null,
      ...donnees,
      lines: { create: calcul.lignes },
    },
  });
  await prisma.quote.update({ where: { id: quote.id }, data: { currentVersionId: version.id } });
  return version.id;
}
