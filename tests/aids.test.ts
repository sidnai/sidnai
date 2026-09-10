import { describe, expect, it } from 'vitest';
import { calculateAids, classifyIncomeProfile } from '@/lib/engines/aids';
import { eur } from '@/lib/money';
import { ceeScheme, incomeThresholdScheme, mprScheme } from './fixtures';

const thresholds = incomeThresholdScheme.thresholds!;

const classify = (peopleCount: number, incomeEur: number, ileDeFrance: boolean) =>
  classifyIncomeProfile(
    { peopleCount, taxableIncomeCents: eur(incomeEur), ileDeFrance },
    thresholds,
  ).profile;

describe('Classification BLEU / JAUNE / VIOLET / ROSE', () => {
  it('classe correctement un ménage de 1 personne hors Île-de-France', () => {
    expect(classify(1, 17_363, false)).toBe('BLEU'); // pile au plafond BLEU
    expect(classify(1, 17_364, false)).toBe('JAUNE');
    expect(classify(1, 22_259, false)).toBe('JAUNE'); // pile au plafond JAUNE
    expect(classify(1, 22_260, false)).toBe('VIOLET');
    expect(classify(1, 31_185, false)).toBe('VIOLET'); // pile au plafond VIOLET
    expect(classify(1, 31_186, false)).toBe('ROSE'); // strictement supérieur
  });

  it('applique les plafonds Île-de-France, plus élevés que hors IDF', () => {
    // 30 000 € pour 2 personnes : BLEU en IDF (plafond 35 270),
    // JAUNE hors IDF (plafond BLEU 25 393, plafond JAUNE 32 553).
    expect(classify(2, 30_000, true)).toBe('BLEU');
    expect(classify(2, 30_000, false)).toBe('JAUNE');

    // 40 000 € pour 2 personnes : JAUNE en IDF, VIOLET hors IDF.
    expect(classify(2, 40_000, true)).toBe('JAUNE');
    expect(classify(2, 40_000, false)).toBe('VIOLET');
  });

  it('distingue bien IDF et hors IDF sur chaque taille de foyer', () => {
    const cases: Array<[number, number, 'BLEU' | 'JAUNE' | 'VIOLET' | 'ROSE', 'BLEU' | 'JAUNE' | 'VIOLET' | 'ROSE']> = [
      // [personnes, RFR, attendu IDF, attendu hors IDF]
      [3, 42_357, 'BLEU', 'VIOLET'],
      [4, 49_455, 'BLEU', 'VIOLET'],
      [5, 56_580, 'BLEU', 'VIOLET'],
      [5, 60_000, 'JAUNE', 'VIOLET'],
      // Plafond VIOLET hors IDF pour 5 personnes : 73 907 €
      [5, 73_907, 'VIOLET', 'VIOLET'],
      [5, 73_908, 'VIOLET', 'ROSE'],
    ];
    for (const [people, income, idf, province] of cases) {
      expect(classify(people, income, true)).toBe(idf);
      expect(classify(people, income, false)).toBe(province);
    }
  });

  it('applique les majorations au-delà de 5 personnes', () => {
    // Hors IDF, 6 personnes : plafond BLEU = 40 835 + 5 151 = 45 986 €
    expect(classify(6, 45_986, false)).toBe('BLEU');
    expect(classify(6, 45_987, false)).toBe('JAUNE');

    // Hors IDF, 7 personnes : plafond BLEU = 40 835 + 2 × 5 151 = 51 137 €
    expect(classify(7, 51_137, false)).toBe('BLEU');
    expect(classify(7, 51_138, false)).toBe('JAUNE');

    // IDF, 8 personnes : plafond VIOLET = 96 817 + 3 × 12 257 = 133 588 €
    expect(classify(8, 133_588, true)).toBe('VIOLET');
    expect(classify(8, 133_589, true)).toBe('ROSE');
  });

  it('expose les plafonds effectivement appliqués, majorations comprises', () => {
    const result = classifyIncomeProfile(
      { peopleCount: 7, taxableIncomeCents: eur(50_000), ileDeFrance: false },
      thresholds,
    );
    expect(result.appliedThresholds.extraPeople).toBe(2);
    expect(result.appliedThresholds.bleuMaxCents).toBe(eur(40_835 + 2 * 5_151));
    expect(result.appliedThresholds.jauneMaxCents).toBe(eur(52_348 + 2 * 6_598));
    expect(result.appliedThresholds.violetMaxCents).toBe(eur(73_907 + 2 * 9_357));
  });

  it('refuse de classer sans barème et signale un blocage', () => {
    const result = classifyIncomeProfile({ peopleCount: 2, taxableIncomeCents: eur(20_000), ileDeFrance: true }, []);
    expect(result.warnings.some((w) => w.level === 'BLOQUANT')).toBe(true);
  });
});

const baseInput = {
  systemType: 'AIR_EAU' as const,
  incomeThresholdScheme,
  mprScheme,
  ceeScheme,
};

describe("MaPrimeRénov' PAC Air/Eau", () => {
  it('applique 5 000 / 4 000 / 3 000 / 0 € selon le profil', () => {
    const expectations: Array<[number, number]> = [
      // Ménage de 2 personnes hors IDF : plafonds 25 393 / 32 553 / 45 842 €
      [15_000, eur(5_000)], // BLEU
      [30_000, eur(4_000)], // JAUNE
      [40_000, eur(3_000)], // VIOLET
      [80_000, 0], // ROSE
    ];
    for (const [income, expected] of expectations) {
      const result = calculateAids({
        ...baseInput,
        household: { peopleCount: 2, taxableIncomeCents: eur(income), ileDeFrance: false },
        heatedAreaM2: 120,
      });
      expect(result.mprAmountCents).toBe(expected);
    }
  });
});

describe('Prime CEE Air/Eau selon la surface', () => {
  it('applique le barème plein entre 90 et 200 m²', () => {
    const bleu = calculateAids({
      ...baseInput,
      household: { peopleCount: 2, taxableIncomeCents: eur(15_000), ileDeFrance: false },
      heatedAreaM2: 120,
    });
    expect(bleu.ceeAmountCents).toBe(eur(8_650));

    const jaune = calculateAids({
      ...baseInput,
      household: { peopleCount: 2, taxableIncomeCents: eur(30_000), ileDeFrance: false },
      heatedAreaM2: 120,
    });
    expect(jaune.profile).toBe('JAUNE');
    expect(jaune.ceeAmountCents).toBe(eur(4_780));
  });

  it('applique la décote de 1 500 € sous 90 m²', () => {
    const bleu = calculateAids({
      ...baseInput,
      household: { peopleCount: 2, taxableIncomeCents: eur(15_000), ileDeFrance: false },
      heatedAreaM2: 89,
    });
    expect(bleu.ceeAmountCents).toBe(eur(7_150)); // 8 650 - 1 500

    const violet = calculateAids({
      ...baseInput,
      household: { peopleCount: 2, taxableIncomeCents: eur(44_000), ileDeFrance: false },
      heatedAreaM2: 60,
    });
    expect(violet.ceeAmountCents).toBe(eur(3_280)); // 4 780 - 1 500
  });

  it('applique le barème plein exactement à 90 m² et à 200 m²', () => {
    for (const area of [90, 200]) {
      const result = calculateAids({
        ...baseInput,
        household: { peopleCount: 2, taxableIncomeCents: eur(15_000), ileDeFrance: false },
        heatedAreaM2: area,
      });
      expect(result.ceeAmountCents).toBe(eur(8_650));
    }
  });

  it('ne calcule RIEN au-delà de 200 m² et exige une validation administrative', () => {
    const result = calculateAids({
      ...baseInput,
      household: { peopleCount: 2, taxableIncomeCents: eur(15_000), ileDeFrance: false },
      heatedAreaM2: 210,
    });
    expect(result.ceeAmountCents).toBe(0);
    expect(result.blocking).toBe(true);
    expect(result.warnings.some((w) => w.code === 'CEE_SURFACE_HORS_BAREME')).toBe(true);
  });

  it('bloque si la surface chauffée est absente', () => {
    const result = calculateAids({
      ...baseInput,
      household: { peopleCount: 2, taxableIncomeCents: eur(15_000), ileDeFrance: false },
      heatedAreaM2: null,
    });
    expect(result.ceeAmountCents).toBe(0);
    expect(result.warnings.some((w) => w.code === 'CEE_SURFACE_MANQUANTE')).toBe(true);
  });
});

describe('Ballon thermodynamique', () => {
  it("n'ajoute aucune aide et emploie la formulation métier correcte", () => {
    const withTank = calculateAids({
      ...baseInput,
      household: { peopleCount: 2, taxableIncomeCents: eur(15_000), ileDeFrance: false },
      heatedAreaM2: 120,
      includesThermodynamicTank: true,
    });
    const withoutTank = calculateAids({
      ...baseInput,
      household: { peopleCount: 2, taxableIncomeCents: eur(15_000), ileDeFrance: false },
      heatedAreaM2: 120,
    });

    // Le total des aides est strictement identique avec ou sans ballon.
    expect(withTank.totalAidsCents).toBe(withoutTank.totalAidsCents);

    const notice = withTank.warnings.find((w) => w.code === 'BALLON_THERMO_SANS_AIDE');
    expect(notice).toBeDefined();
    // Formulation imposée : « aucune aide intégrée à cette offre / à ce calcul ».
    expect(notice!.message).toContain('intégrée à cette offre');
    // Interdiction d'affirmer qu'aucune aide publique n'existe.
    expect(notice!.message).not.toContain("n'existe");
  });
});

describe('Total des aides et absence de barème', () => {
  it('additionne MPR et CEE', () => {
    const result = calculateAids({
      ...baseInput,
      // 4 personnes hors IDF : plafonds 35 676 / 45 735 / 64 550 €
      household: { peopleCount: 4, taxableIncomeCents: eur(40_000), ileDeFrance: false },
      heatedAreaM2: 110,
    });
    expect(result.profile).toBe('JAUNE');
    expect(result.totalAidsCents).toBe(eur(4_000) + eur(4_780));
  });

  it("n'annonce aucun montant Air/Air tant qu'aucun barème dédié n'existe", () => {
    const result = calculateAids({
      household: { peopleCount: 3, taxableIncomeCents: eur(20_000), ileDeFrance: false },
      systemType: 'AIR_AIR',
      heatedAreaM2: 100,
      incomeThresholdScheme,
      mprScheme: null,
      ceeScheme: null,
    });
    expect(result.totalAidsCents).toBe(0);
    expect(result.blocking).toBe(true);
    expect(result.warnings.some((w) => w.code === 'CEE_BAREME_ABSENT')).toBe(true);
  });
});
