import { describe, expect, it } from 'vitest';
import { addDays, buildFinancialBlock, daysUntil, isDiscountExpired, isQuoteExpired } from '@/lib/engines/financial';
import { calculateAids } from '@/lib/engines/aids';
import { calculatePricing } from '@/lib/engines/pricing';
import { eur, eurosToCents, formatCents } from '@/lib/money';
import { bonusEcologique, ceeScheme, incomeThresholdScheme, mprScheme, priceRules } from './fixtures';

const ISSUED = new Date('2026-09-10T09:00:00.000Z');

const block = (
  salePriceCents: number,
  mpr = 0,
  cee = 0,
  discount: typeof bonusEcologique | null = bonusEcologique,
) =>
  buildFinancialBlock({
    salePriceCents,
    discount,
    mprAmountCents: mpr,
    ceeAmountCents: cee,
    issuedAt: ISSUED,
    quoteValidityDays: 25,
  });

describe('Remise commerciale - Bonus écologique', () => {
  it('majore le prix catalogue de la remise puis la déduit, retombant sur le prix réel', () => {
    const result = block(eur(16_390));
    expect(result.catalogPriceCents).toBe(eur(16_390 + 1_382)); // 17 772 €
    expect(result.discountAmountCents).toBe(eur(1_382));
    expect(result.priceAfterDiscountCents).toBe(eur(16_390));
  });

  it('emploie le libellé obligatoire, jamais « Bonus écologique » seul', () => {
    const result = block(eur(16_390));
    expect(result.discountLabel).toBe('Remise commerciale - Bonus écologique');
  });

  it('reste cohérente quelles que soient les options retenues', () => {
    const withOptions = block(eur(20_390));
    expect(withOptions.catalogPriceCents).toBe(eur(21_772));
    expect(withOptions.priceAfterDiscountCents).toBe(eur(20_390));
  });

  it('signale l’absence de remise active au lieu d’en inventer une', () => {
    const result = block(eur(16_390), 0, 0, null);
    expect(result.discountAmountCents).toBe(0);
    expect(result.catalogPriceCents).toBe(eur(16_390));
    expect(result.warnings.some((w) => w.code === 'REMISE_COMMERCIALE_ABSENTE')).toBe(true);
  });
});

describe('Calcul du reste à charge', () => {
  it('déduit MaPrimeRénov puis la prime CEE du prix après remise', () => {
    const result = block(eur(16_390), eur(5_000), eur(8_650));
    expect(result.totalAidsCents).toBe(eur(13_650));
    expect(result.remainingCostCents).toBe(eur(2_740)); // 16 390 - 13 650
  });

  it('ne descend jamais sous zéro et signale le cas', () => {
    const result = block(eur(5_190), eur(5_000), eur(4_780));
    expect(result.remainingCostCents).toBe(0);
    expect(result.blocking).toBe(true);
    expect(result.warnings.some((w) => w.code === 'RESTE_A_CHARGE_NEGATIF')).toBe(true);
  });

  it('respecte l’ordre d’affichage imposé du bloc financier', () => {
    const result = block(eur(16_390), eur(3_000), eur(4_780));
    const chain =
      result.catalogPriceCents - result.discountAmountCents - result.mprAmountCents - result.ceeAmountCents;
    expect(chain).toBe(result.remainingCostCents);
  });
});

describe('Validités : devis 25 jours, remise 28 jours', () => {
  it('calcule une date limite de devis à J+25', () => {
    const result = block(eur(16_390));
    expect(result.quoteExpiresAt).toEqual(addDays(ISSUED, 25));
    expect(result.quoteExpiresAt.toISOString().slice(0, 10)).toBe('2026-10-05');
  });

  it('calcule une fin de remise à J+28, distincte du devis', () => {
    const result = block(eur(16_390));
    expect(result.discountExpiresAt).toEqual(addDays(ISSUED, 28));
    expect(result.discountExpiresAt!.toISOString().slice(0, 10)).toBe('2026-10-08');
    expect(result.discountExpiresAt!.getTime()).toBeGreaterThan(result.quoteExpiresAt.getTime());
  });

  it('signale explicitement que les deux durées divergent', () => {
    const result = block(eur(16_390));
    expect(result.warnings.some((w) => w.code === 'VALIDITES_DIVERGENTES')).toBe(true);
  });

  it('détecte un devis expiré alors que la remise court encore', () => {
    const result = block(eur(16_390));
    const between = new Date('2026-10-06T12:00:00.000Z');
    expect(isQuoteExpired(result.quoteExpiresAt, between)).toBe(true);
    expect(isDiscountExpired(result.discountExpiresAt, between)).toBe(false);
  });

  it('détecte une remise expirée', () => {
    const result = block(eur(16_390));
    const after = new Date('2026-10-09T12:00:00.000Z');
    expect(isDiscountExpired(result.discountExpiresAt, after)).toBe(true);
  });

  it('compte les jours restants', () => {
    expect(daysUntil(addDays(ISSUED, 25), ISSUED)).toBe(25);
    expect(daysUntil(addDays(ISSUED, -1), ISSUED)).toBe(0);
  });
});

describe('Parcours complet — cas de référence Air/Eau', () => {
  it('produit un reste à charge exact pour un ménage BLEU hors IDF de 120 m²', () => {
    const pricing = calculatePricing({
      systemType: 'AIR_EAU',
      heatedAreaM2: 120,
      powerSupply: 'MONOPHASE',
      selectedOptionCodes: [],
      priceRules,
    });
    const aids = calculateAids({
      household: { peopleCount: 4, taxableIncomeCents: eur(20_000), ileDeFrance: false },
      systemType: 'AIR_EAU',
      heatedAreaM2: 120,
      incomeThresholdScheme,
      mprScheme,
      ceeScheme,
    });
    const financial = buildFinancialBlock({
      salePriceCents: pricing.salePriceCents,
      discount: bonusEcologique,
      mprAmountCents: aids.mprAmountCents,
      ceeAmountCents: aids.ceeAmountCents,
      issuedAt: ISSUED,
      quoteValidityDays: 25,
    });

    expect(aids.profile).toBe('BLEU');
    expect(financial.catalogPriceCents).toBe(eur(17_772));
    expect(financial.discountAmountCents).toBe(eur(1_382));
    expect(financial.priceAfterDiscountCents).toBe(eur(16_390));
    expect(financial.mprAmountCents).toBe(eur(5_000));
    expect(financial.ceeAmountCents).toBe(eur(8_650));
    expect(financial.remainingCostCents).toBe(eur(2_740));
    // Espace fine insécable, conforme au format monétaire français.
    expect(formatCents(financial.remainingCostCents)).toBe('2\u202f740,00\u00a0€');
  });

  it('produit un reste à charge exact pour un ménage ROSE en IDF avec options', () => {
    const pricing = calculatePricing({
      systemType: 'AIR_EAU',
      heatedAreaM2: 85,
      powerSupply: 'TRIPHASE',
      selectedOptionCodes: ['AIR_EAU_OPT_TRIPHASE', 'AIR_EAU_OPT_BALLON_THERMO'],
      priceRules,
    });
    const aids = calculateAids({
      household: { peopleCount: 2, taxableIncomeCents: eur(120_000), ileDeFrance: true },
      systemType: 'AIR_EAU',
      heatedAreaM2: 85,
      includesThermodynamicTank: true,
      incomeThresholdScheme,
      mprScheme,
      ceeScheme,
    });
    const financial = buildFinancialBlock({
      salePriceCents: pricing.salePriceCents,
      discount: bonusEcologique,
      mprAmountCents: aids.mprAmountCents,
      ceeAmountCents: aids.ceeAmountCents,
      issuedAt: ISSUED,
      quoteValidityDays: 25,
    });

    expect(aids.profile).toBe('ROSE');
    expect(pricing.salePriceCents).toBe(eur(18_390)); // 16 390 + 500 + 1 500
    expect(aids.mprAmountCents).toBe(0);
    expect(aids.ceeAmountCents).toBe(eur(3_280)); // 4 780 - décote 1 500 sous 90 m²
    expect(financial.remainingCostCents).toBe(eur(15_110));
  });
});

describe('Arithmétique monétaire', () => {
  it('convertit sans erreur de flottant', () => {
    expect(eurosToCents('16 390,10')).toBe(1_639_010);
    expect(eurosToCents(16_390.1)).toBe(1_639_010);
    expect(eurosToCents('1382')).toBe(138_200);
    expect(eurosToCents('0,07')).toBe(7);
  });

  it('rejette une saisie invalide plutôt que de deviner', () => {
    expect(() => eurosToCents('mille euros')).toThrow();
    expect(() => eurosToCents('16,999')).toThrow();
  });
});
