import { describe, expect, it } from 'vitest';
import { calculatePricing } from '@/lib/engines/pricing';
import { eur } from '@/lib/money';
import { priceRules } from './fixtures';

const airEau = (options: string[] = [], overrides: Partial<Parameters<typeof calculatePricing>[0]> = {}) =>
  calculatePricing({
    systemType: 'AIR_EAU',
    heatedAreaM2: 120,
    powerSupply: 'MONOPHASE',
    selectedOptionCodes: options,
    priceRules,
    ...overrides,
  });

const airAir = (
  splitCount: number,
  options: string[] = [],
  monoSplitPriceCode: string | null = null,
) =>
  calculatePricing({
    systemType: 'AIR_AIR',
    heatedAreaM2: 90,
    powerSupply: 'MONOPHASE',
    splitCount,
    monoSplitPriceCode,
    selectedOptionCodes: options,
    priceRules,
  });

describe('Tarification Air/Eau', () => {
  it('applique 16 390 € TTC pour la configuration de base', () => {
    const result = airEau();
    expect(result.salePriceCents).toBe(eur(16_390));
    expect(result.blocking).toBe(false);
  });

  it('ajoute 2 000 € pour le kit bi-zone', () => {
    expect(airEau(['AIR_EAU_OPT_BI_ZONE']).salePriceCents).toBe(eur(18_390));
  });

  it('ajoute 500 € pour le triphasé, sur un logement triphasé', () => {
    const result = airEau(['AIR_EAU_OPT_TRIPHASE'], { powerSupply: 'TRIPHASE' });
    expect(result.salePriceCents).toBe(eur(16_890));
    expect(result.blocking).toBe(false);
  });

  it("refuse l'option triphasé sur un logement monophasé", () => {
    const result = airEau(['AIR_EAU_OPT_TRIPHASE']);
    expect(result.blocking).toBe(true);
    expect(result.warnings.some((w) => w.code === 'OPTION_ALIMENTATION_INCOHERENTE')).toBe(true);
  });

  it("signale l'option triphasé non cochée sur un logement triphasé", () => {
    const result = airEau([], { powerSupply: 'TRIPHASE' });
    expect(result.warnings.some((w) => w.code === 'OPTION_TRIPHASE_SUGGEREE')).toBe(true);
  });

  it('ajoute 1 500 € pour le ballon thermodynamique', () => {
    expect(airEau(['AIR_EAU_OPT_BALLON_THERMO']).salePriceCents).toBe(eur(17_890));
  });

  it('cumule correctement les trois options', () => {
    const result = airEau(
      ['AIR_EAU_OPT_BI_ZONE', 'AIR_EAU_OPT_TRIPHASE', 'AIR_EAU_OPT_BALLON_THERMO'],
      { powerSupply: 'TRIPHASE' },
    );
    // 16 390 + 2 000 + 500 + 1 500
    expect(result.salePriceCents).toBe(eur(20_390));
    expect(result.blocking).toBe(false);
  });

  it("ne chiffre pas automatiquement au-delà de 200 m²", () => {
    const result = airEau([], { heatedAreaM2: 220 });
    expect(result.baseLine).toBeNull();
    expect(result.blocking).toBe(true);
    expect(result.warnings.some((w) => w.code === 'SURFACE_HORS_TARIF')).toBe(true);
  });

  it('accepte exactement 200 m²', () => {
    expect(airEau([], { heatedAreaM2: 200 }).salePriceCents).toBe(eur(16_390));
  });
});

describe('Tarification Air/Air — chaque configuration', () => {
  it('1 split 3,5 kW = 5 190 €', () => {
    expect(airAir(1, [], 'AIR_AIR_1_SPLIT_35').salePriceCents).toBe(eur(5_190));
  });

  it('1 split 5 kW = 5 690 €', () => {
    expect(airAir(1, [], 'AIR_AIR_1_SPLIT_50').salePriceCents).toBe(eur(5_690));
  });

  it('2 splits = 7 190 €', () => expect(airAir(2).salePriceCents).toBe(eur(7_190)));
  it('3 splits = 8 190 €', () => expect(airAir(3).salePriceCents).toBe(eur(8_190)));
  it('4 splits = 9 190 €', () => expect(airAir(4).salePriceCents).toBe(eur(9_190)));
  it('5 splits = 10 990 €', () => expect(airAir(5).salePriceCents).toBe(eur(10_990)));

  it('ajoute 180 € pour la pompe de relevage', () => {
    expect(airAir(3, ['AIR_AIR_OPT_POMPE_RELEVAGE']).salePriceCents).toBe(eur(8_370));
  });

  it('bloque un mono-split dont la puissance tarifée n’est pas choisie', () => {
    const result = airAir(1);
    expect(result.blocking).toBe(true);
    expect(result.warnings.some((w) => w.code === 'AIR_AIR_MONOSPLIT_TARIF_NON_CHOISI')).toBe(true);
  });

  it('refuse de chiffrer au-delà de 5 splits', () => {
    const result = airAir(6);
    expect(result.baseLine).toBeNull();
    expect(result.blocking).toBe(true);
  });
});

describe("Entretien annuel — service hors total projet", () => {
  it("est chiffré à 179 € sans entrer dans le prix du projet", () => {
    const result = airEau(['SERVICE_ENTRETIEN_ANNUEL']);
    expect(result.salePriceCents).toBe(eur(16_390));
    expect(result.excludedLines).toHaveLength(1);
    expect(result.excludedLines[0]!.totalCents).toBe(eur(179));
  });
});

describe('Robustesse du moteur', () => {
  it('bloque sur une option inconnue plutôt que de l’ignorer', () => {
    const result = airEau(['OPTION_QUI_NEXISTE_PAS']);
    expect(result.blocking).toBe(true);
    expect(result.warnings.some((w) => w.code === 'OPTION_INCONNUE')).toBe(true);
  });

  it('bloque si aucun tarif de base n’est actif', () => {
    const result = calculatePricing({
      systemType: 'AIR_EAU',
      heatedAreaM2: 100,
      powerSupply: 'MONOPHASE',
      selectedOptionCodes: [],
      priceRules: priceRules.filter((r) => r.code !== 'AIR_EAU_BASE'),
    });
    expect(result.blocking).toBe(true);
    expect(result.warnings.some((w) => w.code === 'TARIF_BASE_ABSENT')).toBe(true);
  });
});
