/**
 * Chargement des barèmes ACTIFS à une date donnée, converti en « snapshots »
 * consommables par les moteurs purs.
 *
 * Un barème expiré n'est jamais proposé automatiquement : le filtre de date
 * est appliqué ici, une seule fois, pour tous les moteurs.
 */

import 'server-only';
import { prisma } from '@/lib/db';
import type { Prisma, SystemType as DbSystemType } from '@prisma/client';
import type {
  AidSchemeSnapshot,
  DiscountSnapshot,
  PriceRuleConditions,
  PriceRuleSnapshot,
} from '@/lib/engines/types';
import type {
  ClimateBaseTemperatureSnapshot,
  ProductSnapshot,
  SizingCoefficientSnapshot,
} from '@/lib/engines/sizing-common';

function activeAt(date: Date) {
  return {
    active: true,
    validFrom: { lte: date },
    OR: [{ validUntil: null }, { validUntil: { gte: date } }],
  };
}

export async function loadAidScheme(
  code: string,
  systemType: DbSystemType | null,
  at: Date = new Date(),
): Promise<AidSchemeSnapshot | null> {
  const scheme = await prisma.aidScheme.findFirst({
    where: {
      code,
      ...(systemType ? { OR: [{ systemType }, { systemType: null }] } : {}),
      ...activeAt(at),
    },
    include: { amounts: true, thresholds: true },
    orderBy: [{ validFrom: 'desc' }, { version: 'desc' }],
  });
  if (!scheme) return null;

  return {
    id: scheme.id,
    type: scheme.type,
    code: scheme.code,
    label: scheme.label,
    operator: scheme.operator,
    campaign: scheme.campaign,
    systemType: scheme.systemType,
    sourceReference: scheme.sourceReference,
    version: scheme.version,
    validFrom: scheme.validFrom.toISOString(),
    validUntil: scheme.validUntil?.toISOString() ?? null,
    notes: scheme.notes,
    amounts: scheme.amounts.map((amount) => ({
      profile: amount.profile,
      amountCents: amount.amountCents,
      minAreaM2: amount.minAreaM2,
      maxAreaM2: amount.maxAreaM2,
      reductionBelowAreaM2: amount.reductionBelowAreaM2,
      reductionBelowAreaCents: amount.reductionBelowAreaCents,
      note: amount.note,
    })),
    thresholds: scheme.thresholds.map((row) => ({
      peopleCount: row.peopleCount,
      isIncrement: row.isIncrement,
      ileDeFrance: row.ileDeFrance,
      bleuMaxCents: row.bleuMaxCents,
      jauneMaxCents: row.jauneMaxCents,
      violetMaxCents: row.violetMaxCents,
    })),
  };
}

export interface AidSchemeBundle {
  incomeThresholds: AidSchemeSnapshot | null;
  mpr: AidSchemeSnapshot | null;
  cee: AidSchemeSnapshot | null;
}

export async function loadAidSchemes(
  systemType: DbSystemType,
  at: Date = new Date(),
): Promise<AidSchemeBundle> {
  const [incomeThresholds, mpr, cee] = await Promise.all([
    loadAidScheme('PLAFONDS_RESSOURCES', null, at),
    prisma.aidScheme
      .findFirst({
        where: { type: 'MPR', systemType, ...activeAt(at) },
        include: { amounts: true, thresholds: true },
        orderBy: [{ validFrom: 'desc' }, { version: 'desc' }],
      })
      .then((s) => (s ? loadAidScheme(s.code, systemType, at) : null)),
    prisma.aidScheme
      .findFirst({
        where: { type: 'CEE', systemType, ...activeAt(at) },
        include: { amounts: true },
        orderBy: [{ validFrom: 'desc' }, { version: 'desc' }],
      })
      .then((s) => (s ? loadAidScheme(s.code, systemType, at) : null)),
  ]);
  return { incomeThresholds, mpr, cee };
}

export async function loadPriceRules(at: Date = new Date()): Promise<PriceRuleSnapshot[]> {
  const rules = await prisma.priceRule.findMany({
    where: activeAt(at),
    orderBy: [{ kind: 'asc' }, { code: 'asc' }],
  });
  return rules.map((rule) => ({
    id: rule.id,
    code: rule.code,
    label: rule.label,
    kind: rule.kind,
    systemType: rule.systemType,
    amountCents: rule.amountCents,
    vatRateBps: rule.vatRateBps,
    conditions: (rule.conditions as PriceRuleConditions | null) ?? null,
    description: rule.description,
    version: rule.version,
    validFrom: rule.validFrom.toISOString(),
    validUntil: rule.validUntil?.toISOString() ?? null,
  }));
}

export async function loadDiscount(
  systemType: DbSystemType | null,
  at: Date = new Date(),
): Promise<DiscountSnapshot | null> {
  const discount = await prisma.discount.findFirst({
    where: {
      ...(systemType ? { OR: [{ systemType }, { systemType: null }] } : {}),
      ...activeAt(at),
    },
    orderBy: [{ validFrom: 'desc' }, { version: 'desc' }],
  });
  if (!discount) return null;
  return {
    id: discount.id,
    code: discount.code,
    label: discount.label,
    amountCents: discount.amountCents,
    validityDays: discount.validityDays,
    systemType: discount.systemType,
    version: discount.version,
    validFrom: discount.validFrom.toISOString(),
    validUntil: discount.validUntil?.toISOString() ?? null,
  };
}

const PRODUCT_SELECT = {
  id: true,
  family: true,
  brand: true,
  range: true,
  model: true,
  commercialRef: true,
  articleCode: true,
  heatingPowerW: true,
  coolingPowerW: true,
  powerSupply: true,
  refrigerant: true,
  maxIndoorUnits: true,
  sourceDocument: true,
  sourceVersion: true,
  performancePoints: {
    select: { outdoorTempDeciC: true, flowTempC: true, availablePowerW: true, cop: true, sourceDocument: true },
  },
} satisfies Prisma.ProductSelect;

export async function loadProducts(families: string[]): Promise<ProductSnapshot[]> {
  const products = await prisma.product.findMany({
    where: { active: true, family: { in: families as never } },
    select: PRODUCT_SELECT,
    orderBy: [{ range: 'asc' }, { heatingPowerW: 'asc' }],
  });
  return products.map((p) => ({ ...p, family: String(p.family) }));
}

export async function loadClimateTable(at: Date = new Date()): Promise<ClimateBaseTemperatureSnapshot[]> {
  const rows = await prisma.climateBaseTemperature.findMany({ where: activeAt(at) });
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    label: row.label,
    departments: row.departments,
    baseTempDeciC: row.baseTempDeciC,
    technicallyValidated: row.technicallyValidated,
    allowedForAirWater: row.allowedForAirWater,
    allowedForAirAir: row.allowedForAirAir,
    sourceReference: row.sourceReference,
  }));
}

export async function loadSizingCoefficients(at: Date = new Date()): Promise<SizingCoefficientSnapshot[]> {
  const rows = await prisma.sizingCoefficient.findMany({ where: activeAt(at) });
  return rows.map((row) => ({
    id: row.id,
    systemType: row.systemType,
    insulationLevel: row.insulationLevel,
    coefficientMilli: row.coefficientMilli,
    technicallyValidated: row.technicallyValidated,
    sourceReference: row.sourceReference,
  }));
}

export async function loadCompatibilities(): Promise<{ parentId: string; childId: string }[]> {
  return prisma.productCompatibility.findMany({ select: { parentId: true, childId: true } });
}

/** Textes actifs, indexés par code. Les textes non validés sont exclus. */
export async function loadTexts(at: Date = new Date()): Promise<Map<string, string>> {
  const rows = await prisma.textTemplate.findMany({ where: activeAt(at) });
  return new Map(rows.map((row) => [row.code, row.content] as const));
}

/** Textes exigeant encore une validation contractuelle (affichés en alerte). */
export async function loadUnvalidatedTexts(): Promise<string[]> {
  const rows = await prisma.textTemplate.findMany({
    where: { requiresLegalValidation: true, validatedAt: null },
    select: { label: true },
  });
  return rows.map((row) => row.label);
}
