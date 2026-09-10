/**
 * Jeux de barèmes utilisés par les tests métier.
 * Les valeurs reprennent STRICTEMENT le cahier des charges V1.
 */

import { eur } from '@/lib/money';
import type { AidSchemeSnapshot, DiscountSnapshot, PriceRuleSnapshot } from '@/lib/engines/types';

const VALID_FROM = '2026-01-01T00:00:00.000Z';

export const incomeThresholdScheme: AidSchemeSnapshot = {
  id: 'scheme-plafonds-2026',
  type: 'MPR',
  code: 'PLAFONDS_RESSOURCES',
  label: 'Plafonds de ressources MaPrimeRénov 2026',
  version: 1,
  validFrom: VALID_FROM,
  amounts: [],
  thresholds: [
    // Île-de-France
    { peopleCount: 1, isIncrement: false, ileDeFrance: true, bleuMaxCents: eur(24_031), jauneMaxCents: eur(29_253), violetMaxCents: eur(40_851) },
    { peopleCount: 2, isIncrement: false, ileDeFrance: true, bleuMaxCents: eur(35_270), jauneMaxCents: eur(42_933), violetMaxCents: eur(60_051) },
    { peopleCount: 3, isIncrement: false, ileDeFrance: true, bleuMaxCents: eur(42_357), jauneMaxCents: eur(51_564), violetMaxCents: eur(71_846) },
    { peopleCount: 4, isIncrement: false, ileDeFrance: true, bleuMaxCents: eur(49_455), jauneMaxCents: eur(60_208), violetMaxCents: eur(84_562) },
    { peopleCount: 5, isIncrement: false, ileDeFrance: true, bleuMaxCents: eur(56_580), jauneMaxCents: eur(68_877), violetMaxCents: eur(96_817) },
    { peopleCount: null, isIncrement: true, ileDeFrance: true, bleuMaxCents: eur(7_116), jauneMaxCents: eur(8_663), violetMaxCents: eur(12_257) },
    // Hors Île-de-France
    { peopleCount: 1, isIncrement: false, ileDeFrance: false, bleuMaxCents: eur(17_363), jauneMaxCents: eur(22_259), violetMaxCents: eur(31_185) },
    { peopleCount: 2, isIncrement: false, ileDeFrance: false, bleuMaxCents: eur(25_393), jauneMaxCents: eur(32_553), violetMaxCents: eur(45_842) },
    { peopleCount: 3, isIncrement: false, ileDeFrance: false, bleuMaxCents: eur(30_540), jauneMaxCents: eur(39_148), violetMaxCents: eur(55_196) },
    { peopleCount: 4, isIncrement: false, ileDeFrance: false, bleuMaxCents: eur(35_676), jauneMaxCents: eur(45_735), violetMaxCents: eur(64_550) },
    { peopleCount: 5, isIncrement: false, ileDeFrance: false, bleuMaxCents: eur(40_835), jauneMaxCents: eur(52_348), violetMaxCents: eur(73_907) },
    { peopleCount: null, isIncrement: true, ileDeFrance: false, bleuMaxCents: eur(5_151), jauneMaxCents: eur(6_598), violetMaxCents: eur(9_357) },
  ],
};

export const mprScheme: AidSchemeSnapshot = {
  id: 'scheme-mpr-air-eau-2026',
  type: 'MPR',
  code: 'MPR_PAC_AIR_EAU',
  label: "MaPrimeRénov' — PAC Air/Eau 2026",
  systemType: 'AIR_EAU',
  version: 1,
  validFrom: VALID_FROM,
  amounts: [
    { profile: 'BLEU', amountCents: eur(5_000), minAreaM2: null, maxAreaM2: null, reductionBelowAreaM2: null, reductionBelowAreaCents: null },
    { profile: 'JAUNE', amountCents: eur(4_000), minAreaM2: null, maxAreaM2: null, reductionBelowAreaM2: null, reductionBelowAreaCents: null },
    { profile: 'VIOLET', amountCents: eur(3_000), minAreaM2: null, maxAreaM2: null, reductionBelowAreaM2: null, reductionBelowAreaCents: null },
    { profile: 'ROSE', amountCents: 0, minAreaM2: null, maxAreaM2: null, reductionBelowAreaM2: null, reductionBelowAreaCents: null },
  ],
};

const ceeArea = { minAreaM2: 90, maxAreaM2: 200, reductionBelowAreaM2: 90, reductionBelowAreaCents: eur(1_500) };

export const ceeScheme: AidSchemeSnapshot = {
  id: 'scheme-cee-air-eau-v1',
  type: 'CEE',
  code: 'CEE_PAC_AIR_EAU',
  label: 'Prime CEE — PAC Air/Eau (barème métier V1)',
  operator: 'Opérateur à renseigner',
  campaign: 'Campagne V1',
  systemType: 'AIR_EAU',
  version: 1,
  validFrom: VALID_FROM,
  amounts: [
    { profile: 'BLEU', amountCents: eur(8_650), ...ceeArea },
    { profile: 'JAUNE', amountCents: eur(4_780), ...ceeArea },
    { profile: 'VIOLET', amountCents: eur(4_780), ...ceeArea },
    { profile: 'ROSE', amountCents: eur(4_780), ...ceeArea },
  ],
};

export const bonusEcologique: DiscountSnapshot = {
  id: 'discount-bonus',
  code: 'BONUS_ECOLOGIQUE',
  label: 'Remise commerciale - Bonus écologique',
  amountCents: eur(1_382),
  validityDays: 28,
  systemType: null,
  version: 1,
  validFrom: VALID_FROM,
};

function rule(
  code: string,
  label: string,
  kind: PriceRuleSnapshot['kind'],
  systemType: PriceRuleSnapshot['systemType'],
  amount: number,
  conditions: PriceRuleSnapshot['conditions'] = null,
): PriceRuleSnapshot {
  return {
    id: `rule-${code}`,
    code,
    label,
    kind,
    systemType,
    amountCents: eur(amount),
    vatRateBps: null,
    conditions,
    version: 1,
    validFrom: VALID_FROM,
  };
}

export const priceRules: PriceRuleSnapshot[] = [
  rule('AIR_EAU_BASE', 'PAC Air/Eau Bosch + ballon électrique', 'BASE', 'AIR_EAU', 16_390, { maxHeatedAreaM2: 200 }),
  rule('AIR_EAU_OPT_BI_ZONE', 'Kit bi-zone', 'OPTION', 'AIR_EAU', 2_000),
  rule('AIR_EAU_OPT_TRIPHASE', 'Alimentation triphasée', 'OPTION', 'AIR_EAU', 500, { requiresPowerSupply: 'TRIPHASE' }),
  rule('AIR_EAU_OPT_BALLON_THERMO', 'Ballon thermodynamique', 'OPTION', 'AIR_EAU', 1_500),
  rule('AIR_AIR_1_SPLIT_35', '1 split 3,5 kW', 'BASE', 'AIR_AIR', 5_190, { splitCount: 1, articleCode: '7733701736' }),
  rule('AIR_AIR_1_SPLIT_50', '1 split 5 kW', 'BASE', 'AIR_AIR', 5_690, { splitCount: 1, articleCode: '7733701737' }),
  rule('AIR_AIR_2_SPLITS', '2 splits', 'BASE', 'AIR_AIR', 7_190, { splitCount: 2 }),
  rule('AIR_AIR_3_SPLITS', '3 splits', 'BASE', 'AIR_AIR', 8_190, { splitCount: 3 }),
  rule('AIR_AIR_4_SPLITS', '4 splits', 'BASE', 'AIR_AIR', 9_190, { splitCount: 4 }),
  rule('AIR_AIR_5_SPLITS', '5 splits', 'BASE', 'AIR_AIR', 10_990, { splitCount: 5 }),
  rule('AIR_AIR_OPT_POMPE_RELEVAGE', 'Pompe de relevage', 'OPTION', 'AIR_AIR', 180),
  rule('SERVICE_ENTRETIEN_ANNUEL', 'Entretien annuel', 'SERVICE', null, 179, { excludedFromProjectTotal: true }),
];
