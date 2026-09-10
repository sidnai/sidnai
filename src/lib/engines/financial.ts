/**
 * MOTEUR FINANCIER — construit le bloc financier du devis dans l'ordre
 * d'affichage OBLIGATOIRE du cahier des charges (§11.3) :
 *
 *   1. Prix catalogue avant remise
 *   2. Remise commerciale - Bonus écologique
 *   3. Prix après remise
 *   4. MaPrimeRénov' estimée
 *   5. Prime CEE estimée
 *   6. RESTE À CHARGE TTC        <- élément visuel principal
 *
 * RÈGLE MÉTIER STRUCTURANTE (§7.3) : le prix catalogue est construit en
 * MAJORANT le prix de vente réel du montant de la remise, puis la remise est
 * appliquée pour retomber exactement sur le prix de vente réel.
 *   prix_catalogue      = prix_de_vente_réel + remise
 *   prix_après_remise   = prix_de_vente_réel
 *
 * Le « Bonus écologique » est une REMISE COMMERCIALE INTERNE. Il n'est jamais
 * présenté comme MaPrimeRénov', CEE, subvention publique ou aide de l'État.
 */

import { addCents, clampToZero, subtractCents, type Cents } from '@/lib/money';
import { hasBlocking, warning, type DiscountSnapshot, type EngineWarning } from './types';

export interface FinancialInput {
  /** Prix de vente réel TTC issu du moteur de pricing. */
  salePriceCents: Cents;
  /** Remise commerciale applicable, ou null si aucune n'est active. */
  discount: DiscountSnapshot | null;
  mprAmountCents: Cents;
  ceeAmountCents: Cents;
  /** Date d'émission du devis — base de calcul des deux échéances. */
  issuedAt: Date;
  /** Durée de validité du devis en jours (paramétrable, 25 jours en V1). */
  quoteValidityDays: number;
}

export interface FinancialBlock {
  catalogPriceCents: Cents;
  discountLabel: string | null;
  discountAmountCents: Cents;
  priceAfterDiscountCents: Cents;
  mprAmountCents: Cents;
  ceeAmountCents: Cents;
  totalAidsCents: Cents;
  remainingCostCents: Cents;
  /** Date limite de validité du devis. */
  quoteExpiresAt: Date;
  /** Date de fin de la remise commerciale (durée propre, distincte du devis). */
  discountExpiresAt: Date | null;
  warnings: EngineWarning[];
  blocking: boolean;
}

/** Ajoute un nombre entier de jours à une date, sans dériver sur les fuseaux. */
export function addDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setDate(result.getDate() + days);
  return result;
}

export function buildFinancialBlock(input: FinancialInput): FinancialBlock {
  const warnings: EngineWarning[] = [];

  const discountAmountCents = input.discount?.amountCents ?? 0;
  const discountLabel = input.discount?.label ?? null;

  if (!input.discount) {
    warnings.push(
      warning(
        'REMISE_COMMERCIALE_ABSENTE',
        'ATTENTION',
        "Aucune remise commerciale active : le devis est établi sans « Remise commerciale - Bonus écologique ».",
      ),
    );
  }

  // Prix catalogue = prix de vente réel majoré du montant de la remise.
  const catalogPriceCents = addCents(input.salePriceCents, discountAmountCents);
  // Prix après remise = on retombe exactement sur le prix de vente réel.
  const priceAfterDiscountCents = subtractCents(catalogPriceCents, discountAmountCents);

  const totalAidsCents = addCents(input.mprAmountCents, input.ceeAmountCents);
  const rawRemaining = subtractCents(priceAfterDiscountCents, input.mprAmountCents, input.ceeAmountCents);

  if (rawRemaining < 0) {
    warnings.push(
      warning(
        'RESTE_A_CHARGE_NEGATIF',
        'BLOQUANT',
        `Les aides estimées (${totalAidsCents / 100} €) dépassent le prix après remise (${priceAfterDiscountCents / 100} €). Vérifiez les barèmes et la configuration avant d'éditer le devis.`,
      ),
    );
  }
  const remainingCostCents = clampToZero(rawRemaining);

  if (input.quoteValidityDays <= 0) {
    warnings.push(
      warning(
        'VALIDITE_DEVIS_INVALIDE',
        'BLOQUANT',
        'La durée de validité du devis doit être strictement positive. PARAMÉTRAGE / VALIDATION REQUIS.',
      ),
    );
  }

  const quoteExpiresAt = addDays(input.issuedAt, Math.max(input.quoteValidityDays, 0));
  const discountExpiresAt = input.discount
    ? addDays(input.issuedAt, input.discount.validityDays)
    : null;

  // Alerte 5 du cahier des charges : les deux durées diffèrent volontairement
  // en V1 (25 jours / 28 jours). Le CRM affiche les deux dates distinctement.
  if (input.discount && input.discount.validityDays !== input.quoteValidityDays) {
    warnings.push(
      warning(
        'VALIDITES_DIVERGENTES',
        'INFO',
        `Deux échéances distinctes : devis valable ${input.quoteValidityDays} jours, « ${input.discount.label} » valable ${input.discount.validityDays} jours. Les deux dates sont affichées sur le devis.`,
      ),
    );
  }

  return {
    catalogPriceCents,
    discountLabel,
    discountAmountCents,
    priceAfterDiscountCents,
    mprAmountCents: input.mprAmountCents,
    ceeAmountCents: input.ceeAmountCents,
    totalAidsCents,
    remainingCostCents,
    quoteExpiresAt,
    discountExpiresAt,
    warnings,
    blocking: hasBlocking(warnings),
  };
}

/** Un devis est expiré dès lors que la date de référence dépasse l'échéance. */
export function isQuoteExpired(expiresAt: Date, reference: Date = new Date()): boolean {
  return reference.getTime() > expiresAt.getTime();
}

export function isDiscountExpired(expiresAt: Date | null, reference: Date = new Date()): boolean {
  if (!expiresAt) return false;
  return reference.getTime() > expiresAt.getTime();
}

/** Nombre de jours entiers restants avant une échéance (0 si dépassée). */
export function daysUntil(target: Date, reference: Date = new Date()): number {
  const millis = target.getTime() - reference.getTime();
  if (millis <= 0) return 0;
  return Math.ceil(millis / 86_400_000);
}
