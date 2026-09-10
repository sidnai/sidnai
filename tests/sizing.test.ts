import { describe, expect, it } from 'vitest';
import { calculateAirWaterSizing } from '@/lib/engines/sizing-air-water';
import { calculateAirAirSizing } from '@/lib/engines/sizing-air-air';
import type {
  ClimateBaseTemperatureSnapshot,
  ProductSnapshot,
  SizingCoefficientSnapshot,
} from '@/lib/engines/sizing-common';

// ---------------------------------------------------------------------------
// Jeux de paramètres. ATTENTION : les coefficients ci-dessous sont des valeurs
// de TEST arbitraires servant à vérifier la mécanique du moteur. Le cahier des
// charges n'en fournit aucun : en base, ces lignes sont VIDES et non validées.
// ---------------------------------------------------------------------------

const validatedClimate: ClimateBaseTemperatureSnapshot = {
  id: 'tbase-validee',
  code: 'TBASE_ENTREPRISE',
  label: 'Table entreprise validée (test)',
  departments: ['69'],
  baseTempDeciC: -70,
  technicallyValidated: true,
  allowedForAirWater: true,
  allowedForAirAir: false,
};

const emptyClimate: ClimateBaseTemperatureSnapshot = {
  ...validatedClimate,
  id: 'tbase-vide',
  baseTempDeciC: null,
  technicallyValidated: false,
};

const airAirZone: ClimateBaseTemperatureSnapshot = {
  id: 'zone-h1',
  code: 'H1',
  label: 'Zone H1',
  departments: ['69'],
  baseTempDeciC: -90,
  technicallyValidated: false,
  allowedForAirWater: false,
  allowedForAirAir: true,
};

const validatedCoefficient = (systemType: 'AIR_EAU' | 'AIR_AIR'): SizingCoefficientSnapshot => ({
  id: `coef-${systemType}`,
  systemType,
  insulationLevel: 'MOYENNE',
  coefficientMilli: 1_100,
  technicallyValidated: true,
});

const emptyCoefficient: SizingCoefficientSnapshot = {
  id: 'coef-vide',
  systemType: 'AIR_EAU',
  insulationLevel: 'MOYENNE',
  coefficientMilli: null,
  technicallyValidated: false,
};

const product = (over: Partial<ProductSnapshot> & Pick<ProductSnapshot, 'id' | 'commercialRef'>): ProductSnapshot => ({
  family: 'PAC_AIR_EAU_GROUPE_EXTERIEUR',
  brand: 'Bosch',
  range: 'Compress 3800i AW',
  model: over.commercialRef,
  heatingPowerW: null,
  coolingPowerW: null,
  powerSupply: 'MONOPHASE',
  ...over,
});

const airWaterCatalog: ProductSnapshot[] = [
  product({ id: 'aw4', commercialRef: 'CS3800i AW 4 O-S', heatingPowerW: 4_000 }),
  product({ id: 'aw6', commercialRef: 'CS3800i AW 6 O-S', heatingPowerW: 6_000 }),
  product({ id: 'aw7', commercialRef: 'CS3800i AW 7 O-S', heatingPowerW: 7_000 }),
  product({ id: 'aw10', commercialRef: 'CS3800i AW 10 O-S', heatingPowerW: 10_000 }),
  product({ id: 'aw13', commercialRef: 'CS3800i AW 13 O-S', heatingPowerW: 13_000 }),
  product({ id: 'aw10t', commercialRef: 'CS3800i AW 10 O-T', heatingPowerW: 10_000, powerSupply: 'TRIPHASE' }),
  product({ id: 'aw13t', commercialRef: 'CS3800i AW 13 O-T', heatingPowerW: 13_000, powerSupply: 'TRIPHASE' }),
];

const airWaterInput = (over: Partial<Parameters<typeof calculateAirWaterSizing>[0]> = {}) =>
  calculateAirWaterSizing({
    department: '69',
    climateZoneCode: null,
    heatedAreaM2: 120,
    ceilingHeightCm: 250,
    insulationLevel: 'MOYENNE',
    indoorSetpointC: 20,
    flowTempC: 45,
    emitterType: 'RADIATEURS_BASSE_TEMPERATURE',
    powerSupply: 'MONOPHASE',
    includesDomesticHotWater: true,
    safetyMarginBps: 0,
    climateTable: [validatedClimate],
    coefficients: [validatedCoefficient('AIR_EAU')],
    catalog: airWaterCatalog,
    ...over,
  });

describe('Dimensionnement Air/Eau — calcul', () => {
  it('calcule les déperditions par volume × coefficient × ΔT', () => {
    const result = airWaterInput();
    // 120 m² × 2,50 m = 300 m³ ; ΔT = 20 - (-7) = 27 K ; G = 1,1 W/(m³·K)
    // 300 × 1,1 × 27 = 8 910 W
    expect(result.heatLossW).toBe(8_910);
    expect(result.requiredPowerW).toBe(8_910);
  });

  it('applique la marge de sécurité paramétrée', () => {
    const result = airWaterInput({ safetyMarginBps: 1_000 }); // +10 %
    expect(result.requiredPowerW).toBe(9_801);
  });

  it('propose la plus petite référence couvrant le besoin', () => {
    const result = airWaterInput();
    expect(result.proposedProduct?.commercialRef).toBe('CS3800i AW 10 O-S');
  });
});

describe('Dimensionnement Air/Eau — sélection mono / tri', () => {
  it('ne propose que des références O-S sur un logement monophasé', () => {
    const result = airWaterInput({ powerSupply: 'MONOPHASE' });
    expect(result.candidates.every((c) => c.product.powerSupply === 'MONOPHASE')).toBe(true);
    expect(result.candidates.every((c) => c.product.commercialRef.endsWith('O-S'))).toBe(true);
  });

  it('ne propose que des références O-T sur un logement triphasé', () => {
    const result = airWaterInput({ powerSupply: 'TRIPHASE' });
    expect(result.candidates.every((c) => c.product.commercialRef.endsWith('O-T'))).toBe(true);
    expect(result.proposedProduct?.commercialRef).toBe('CS3800i AW 10 O-T');
  });

  it("bloque si l'alimentation n'est pas renseignée", () => {
    const result = airWaterInput({ powerSupply: null });
    expect(result.warnings.some((w) => w.code === 'ALIMENTATION_MANQUANTE')).toBe(true);
    expect(result.status).not.toBe('CONFORME');
  });
});

describe('Dimensionnement Air/Eau — garde-fous', () => {
  it('exige un paramétrage quand le coefficient n’est pas renseigné', () => {
    const result = airWaterInput({ coefficients: [emptyCoefficient] });
    expect(result.status).toBe('PARAMETRAGE_REQUIS');
    expect(result.heatLossW).toBeNull();
    expect(result.proposedProduct).toBeNull();
    expect(result.warnings.some((w) => w.code === 'COEFFICIENT_NON_RENSEIGNE')).toBe(true);
  });

  it('exige un paramétrage quand la table Tbase est vide', () => {
    const result = airWaterInput({ climateTable: [emptyClimate] });
    expect(result.status).toBe('PARAMETRAGE_REQUIS');
    expect(result.warnings.some((w) => w.code === 'TBASE_NON_RENSEIGNEE')).toBe(true);
  });

  it('refuse une zone H1/H2/H3 comme Tbase réglementaire Air/Eau', () => {
    const result = airWaterInput({ climateTable: [airAirZone] });
    expect(result.warnings.some((w) => w.code === 'TBASE_INTROUVABLE')).toBe(true);
    expect(result.status).toBe('PARAMETRAGE_REQUIS');
  });

  it('bloque une Tbase non validée par le référent technique', () => {
    const result = airWaterInput({
      climateTable: [{ ...validatedClimate, technicallyValidated: false }],
    });
    expect(result.warnings.some((w) => w.code === 'TBASE_NON_VALIDEE')).toBe(true);
    expect(result.status).toBe('VALIDATION_TECHNIQUE_REQUISE');
  });

  it("n'invente aucune machine quand le besoin dépasse le catalogue", () => {
    const result = airWaterInput({ heatedAreaM2: 400, ceilingHeightCm: 300 });
    expect(result.proposedProduct).toBeNull();
    expect(result.status).toBe('VALIDATION_TECHNIQUE_REQUISE');
    expect(result.warnings.some((w) => w.code === 'BESOIN_HORS_CATALOGUE')).toBe(true);
  });

  it('bloque une consigne intérieure non renseignée plutôt que d’en supposer une', () => {
    const result = airWaterInput({ indoorSetpointC: null });
    expect(result.warnings.some((w) => w.code === 'CONSIGNE_MANQUANTE')).toBe(true);
    expect(result.heatLossW).toBeNull();
  });

  it('signale que la comparaison porte sur la puissance nominale faute de données constructeur', () => {
    const result = airWaterInput();
    expect(result.warnings.some((w) => w.code === 'PUISSANCE_DISPONIBLE_NON_DOCUMENTEE')).toBe(true);
    expect(result.status).toBe('VALIDATION_TECHNIQUE_REQUISE');
  });

  it('devient CONFORME lorsque la puissance disponible aux conditions est documentée', () => {
    const withPerformance = airWaterCatalog.map((p) =>
      p.id === 'aw10'
        ? { ...p, performancePoints: [{ outdoorTempDeciC: -70, flowTempC: 45, availablePowerW: 9_200 }] }
        : p,
    );
    const result = airWaterInput({ catalog: withPerformance });
    expect(result.proposedProduct?.commercialRef).toBe('CS3800i AW 10 O-S');
    expect(result.candidates.find((c) => c.product.id === 'aw10')?.powerBasis).toBe('PERFORMANCE_DOCUMENTEE');
    expect(result.status).toBe('CONFORME');
  });

  it('conserve les hypothèses utilisées pour la note PDF', () => {
    const result = airWaterInput();
    expect(result.assumptions.volumeM3).toBe(300);
    expect(result.assumptions.deltaTK).toBe(27);
    expect(result.assumptions.baseTempDeciC).toBe(-70);
    expect(result.assumptions.coefficientMilli).toBe(1_100);
    expect(result.assumptions.flowTempC).toBe(45);
  });
});

// ---------------------------------------------------------------------------
// Air/Air
// ---------------------------------------------------------------------------

const monoSplits: ProductSnapshot[] = [
  { id: 'cl26', family: 'PAC_AIR_AIR_MONOSPLIT', brand: 'Bosch', range: 'Climate 3000i', model: 'CL3000i-Set 26 E', commercialRef: 'CL3000i-Set 26 E', articleCode: '7733701735', heatingPowerW: 2_900, coolingPowerW: 2_800, powerSupply: 'MONOPHASE' },
  { id: 'cl35', family: 'PAC_AIR_AIR_MONOSPLIT', brand: 'Bosch', range: 'Climate 3000i', model: 'CL3000i-Set 35 E', commercialRef: 'CL3000i-Set 35 E', articleCode: '7733701736', heatingPowerW: 3_800, coolingPowerW: 3_600, powerSupply: 'MONOPHASE' },
  { id: 'cl53', family: 'PAC_AIR_AIR_MONOSPLIT', brand: 'Bosch', range: 'Climate 3000i', model: 'CL3000i-Set 53 E', commercialRef: 'CL3000i-Set 53 E', articleCode: '7733701737', heatingPowerW: 5_600, coolingPowerW: 5_300, powerSupply: 'MONOPHASE' },
  { id: 'cl70', family: 'PAC_AIR_AIR_MONOSPLIT', brand: 'Bosch', range: 'Climate 3000i', model: 'CL3000i-Set 70 E', commercialRef: 'CL3000i-Set 70 E', articleCode: '7733701738', heatingPowerW: 7_300, coolingPowerW: 7_000, powerSupply: 'MONOPHASE' },
];

const multiGroups: ProductSnapshot[] = [
  { id: 'm41', family: 'PAC_AIR_AIR_GROUPE_EXTERIEUR', brand: 'Bosch', range: 'Climate 5000 M', model: 'CL5000M 41/2 E', commercialRef: 'CL5000M 41/2 E', articleCode: '7733701932', heatingPowerW: 4_400, coolingPowerW: 4_100, powerSupply: 'MONOPHASE', maxIndoorUnits: 2 },
  { id: 'm53', family: 'PAC_AIR_AIR_GROUPE_EXTERIEUR', brand: 'Bosch', range: 'Climate 5000 M', model: 'CL5000M 53/2 E', commercialRef: 'CL5000M 53/2 E', articleCode: '7733701933', heatingPowerW: 5_600, coolingPowerW: 5_300, powerSupply: 'MONOPHASE', maxIndoorUnits: 2 },
  { id: 'm62', family: 'PAC_AIR_AIR_GROUPE_EXTERIEUR', brand: 'Bosch', range: 'Climate 5000 M', model: 'CL5000M 62/3 E', commercialRef: 'CL5000M 62/3 E', articleCode: '7733701934', heatingPowerW: 6_500, coolingPowerW: 6_200, powerSupply: 'MONOPHASE', maxIndoorUnits: 3 },
  { id: 'm125', family: 'PAC_AIR_AIR_GROUPE_EXTERIEUR', brand: 'Bosch', range: 'Climate 5000 M', model: 'CL5000M 125/5 E', commercialRef: 'CL5000M 125/5 E', articleCode: '7733701938', heatingPowerW: 12_300, coolingPowerW: 12_300, powerSupply: 'MONOPHASE', maxIndoorUnits: 5 },
];

/** Unités intérieures multi-split : NON FOURNIES par le cahier des charges. */
const indoorUnits: ProductSnapshot[] = [
  { id: 'ui25', family: 'PAC_AIR_AIR_UNITE_INTERIEURE', brand: 'Bosch', range: 'Climate 5000 M', model: 'UI test 2,5 kW', commercialRef: 'UI-TEST-25', heatingPowerW: 2_500, coolingPowerW: 2_400, powerSupply: 'MONOPHASE' },
  { id: 'ui35', family: 'PAC_AIR_AIR_UNITE_INTERIEURE', brand: 'Bosch', range: 'Climate 5000 M', model: 'UI test 3,5 kW', commercialRef: 'UI-TEST-35', heatingPowerW: 3_500, coolingPowerW: 3_400, powerSupply: 'MONOPHASE' },
];

const room = (name: string, areaM2: number, id = name) => ({
  id,
  name,
  areaM2Scaled: areaM2 * 100,
  ceilingHeightCm: 250,
  insulationLevel: null,
});

const airAirInput = (over: Partial<Parameters<typeof calculateAirAirSizing>[0]> = {}) =>
  calculateAirAirSizing({
    department: '69',
    climateZoneCode: 'H1',
    defaultInsulationLevel: 'MOYENNE',
    indoorSetpointC: 20,
    marginBps: 2_000,
    rooms: [room('Séjour', 30)],
    climateTable: [airAirZone],
    coefficients: [validatedCoefficient('AIR_AIR')],
    catalog: [...monoSplits, ...multiGroups, ...indoorUnits],
    compatibilities: [],
    ...over,
  });

describe('Dimensionnement Air/Air', () => {
  it('calcule pièce par pièce et applique la marge de +20 %', () => {
    const result = airAirInput();
    // 30 m² × 2,50 m = 75 m³ ; ΔT = 20 - (-9) = 29 K ; G = 1,1
    // 75 × 1,1 × 29 = 2 392,5 -> 2 393 W ; +20 % = 2 872 W
    expect(result.rooms[0]!.computedPowerW).toBe(2_393);
    expect(result.rooms[0]!.requiredPowerW).toBe(2_872);
  });

  it('propose un Climate 3000i pour 1 split', () => {
    const result = airAirInput();
    expect(result.configuration).toBe('MONO_SPLIT');
    expect(result.rooms[0]!.proposedProduct?.range).toBe('Climate 3000i');
    // Besoin retenu 2 872 W : la plus petite unité qui couvre est le Set 26 E (2 900 W).
    expect(result.rooms[0]!.proposedProduct?.commercialRef).toBe('CL3000i-Set 26 E');
  });

  it('propose un groupe Climate 5000 M pour 2 à 5 splits', () => {
    const result = airAirInput({ rooms: [room('Séjour', 20), room('Chambre', 12)] });
    expect(result.configuration).toBe('MULTI_SPLIT');
    expect(result.proposedOutdoorUnit?.range).toBe('Climate 5000 M');
  });

  it('respecte le nombre maximal d’unités raccordables au groupe', () => {
    const rooms = [room('P1', 12), room('P2', 12), room('P3', 12)];
    const result = airAirInput({ rooms });
    expect(result.proposedOutdoorUnit?.maxIndoorUnits).toBeGreaterThanOrEqual(3);
  });

  it('bloque une combinaison qu’aucun groupe ne couvre', () => {
    const rooms = [room('P1', 60), room('P2', 60), room('P3', 60), room('P4', 60), room('P5', 60)];
    const result = airAirInput({ rooms });
    expect(result.compatibilityBlocked).toBe(true);
    expect(result.status).toBe('VALIDATION_TECHNIQUE_REQUISE');
    expect(result.warnings.some((w) => w.code === 'GROUPE_INCOMPATIBLE')).toBe(true);
  });

  it('bloque une unité intérieure non déclarée compatible avec le groupe', () => {
    const result = airAirInput({
      rooms: [room('Séjour', 20), room('Chambre', 12)],
      // Compatibilités déclarées mais n'incluant pas les unités retenues.
      compatibilities: [{ parentId: 'm41', childId: 'inexistant' }],
    });
    expect(result.compatibilityBlocked).toBe(true);
    expect(result.warnings.some((w) => w.code === 'UNITE_NON_COMPATIBLE')).toBe(true);
  });

  it('refuse plus de 5 splits en V1', () => {
    const rooms = [room('P1', 10), room('P2', 10), room('P3', 10), room('P4', 10), room('P5', 10), room('P6', 10)];
    const result = airAirInput({ rooms });
    expect(result.warnings.some((w) => w.code === 'TROP_DE_SPLITS')).toBe(true);
    expect(result.status).not.toBe('CONFORME');
  });

  it('signale l’absence d’unités intérieures multi-split au catalogue', () => {
    const result = airAirInput({
      rooms: [room('Séjour', 20), room('Chambre', 12)],
      catalog: [...monoSplits, ...multiGroups], // aucune unité intérieure
    });
    expect(result.status).toBe('PARAMETRAGE_REQUIS');
    expect(result.warnings.some((w) => w.code === 'UNITES_INTERIEURES_ABSENTES')).toBe(true);
  });

  it('exige un paramétrage quand le coefficient Air/Air est vide', () => {
    const result = airAirInput({
      coefficients: [{ ...validatedCoefficient('AIR_AIR'), coefficientMilli: null, technicallyValidated: false }],
    });
    expect(result.status).toBe('PARAMETRAGE_REQUIS');
    expect(result.rooms[0]!.requiredPowerW).toBeNull();
  });

  it('signale une unité choisie manuellement en sous-dimensionnement', () => {
    const result = airAirInput({
      // 40 m² -> besoin retenu 3 828 W, très au-dessus des 2 900 W du Set 26 E.
      rooms: [{ ...room('Séjour', 40), selectedProductId: 'cl26' }],
    });
    expect(result.warnings.some((w) => w.code === 'UNITE_SELECTIONNEE_SOUS_DIMENSIONNEE')).toBe(true);
  });

  it('n’accepte aucune gamme hors Climate 3000i en mono-split', () => {
    const result = airAirInput({
      rooms: [{ ...room('Séjour', 20), selectedProductId: 'ui35' }],
    });
    expect(result.compatibilityBlocked).toBe(true);
    expect(result.warnings.some((w) => w.code === 'MONOSPLIT_HORS_GAMME')).toBe(true);
  });
});
