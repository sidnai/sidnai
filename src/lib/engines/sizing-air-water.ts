/**
 * MOTEUR DE DIMENSIONNEMENT PAC AIR/EAU (cahier des charges §9).
 *
 * Deux niveaux volontairement distincts :
 *  1. PRÉ-DIMENSIONNEMENT COMMERCIAL — estimation simplifiée, utilisable en
 *     rendez-vous pour proposer une puissance, toujours étiquetée « estimation ».
 *  2. NOTE TECHNIQUE OPPOSABLE (BAR-TH-171) — exige une table Tbase et des
 *     coefficients VALIDÉS, et doit être datée puis signée par un professionnel
 *     habilité. Le CRM ne peut jamais être le signataire technique.
 *
 * Le calcul de dimensionnement et la SÉLECTION COMMERCIALE du matériel sont
 * deux choses distinctes : le moteur propose, le commercial peut modifier.
 */

import {
  estimateHeatLossW,
  resolveBaseTemperature,
  resolveCoefficient,
  volumeM3Scaled,
  type ClimateBaseTemperatureSnapshot,
  type ProductSnapshot,
  type SizingCoefficientSnapshot,
  type SizingStatus,
} from './sizing-common';
import {
  WARNING_VALIDATION_TECHNIQUE,
  warning,
  type EngineWarning,
  type InsulationLevel,
  type PowerSupply,
} from './types';

export interface AirWaterSizingInput {
  department: string | null;
  climateZoneCode: string | null;
  /** Surface chauffée par la PAC, en m². */
  heatedAreaM2: number | null;
  /** Hauteur sous plafond en centimètres. */
  ceilingHeightCm: number | null;
  insulationLevel: InsulationLevel | null;
  /** Température intérieure de consigne en °C (saisie, jamais devinée). */
  indoorSetpointC: number | null;
  /** Température de base saisie manuellement, en °C × 10 (facultatif). */
  baseTempOverrideDeciC?: number | null;
  /** Température de départ réseau visée en °C. */
  flowTempC: number | null;
  emitterType: string | null;
  powerSupply: PowerSupply | null;
  /** Chauffage seul ou chauffage + ECS. */
  includesDomesticHotWater: boolean;
  /** Marge de sécurité appliquée à la puissance requise, en points de base. */
  safetyMarginBps: number;
  climateTable: readonly ClimateBaseTemperatureSnapshot[];
  coefficients: readonly SizingCoefficientSnapshot[];
  /** Catalogue autorisé : groupes extérieurs Air/Eau actifs. */
  catalog: readonly ProductSnapshot[];
}

export interface AirWaterCandidate {
  product: ProductSnapshot;
  /** Puissance disponible aux conditions retenues, si documentée. */
  availablePowerW: number | null;
  /** Origine de la puissance comparée : point de performance ou nominal. */
  powerBasis: 'PERFORMANCE_DOCUMENTEE' | 'PUISSANCE_NOMINALE' | 'INCONNUE';
  /** Couverture du besoin, en points de base (10 000 = 100 %). */
  coverageRatioBps: number | null;
  suitable: boolean;
  note: string;
}

export interface AirWaterSizingResult {
  status: SizingStatus;
  method: string;
  /** Hypothèses reprises telles quelles dans la note PDF. */
  assumptions: {
    heatedAreaM2: number | null;
    ceilingHeightCm: number | null;
    volumeM3: number | null;
    insulationLevel: InsulationLevel | null;
    coefficientMilli: number | null;
    coefficientValidated: boolean;
    indoorSetpointC: number | null;
    baseTempDeciC: number | null;
    baseTempSource: string | null;
    baseTempValidated: boolean;
    deltaTK: number | null;
    flowTempC: number | null;
    emitterType: string | null;
    powerSupply: PowerSupply | null;
    includesDomesticHotWater: boolean;
    safetyMarginBps: number;
  };
  heatLossW: number | null;
  requiredPowerW: number | null;
  candidates: AirWaterCandidate[];
  /** Référence proposée par le moteur (le commercial peut la modifier). */
  proposedProduct: ProductSnapshot | null;
  warnings: EngineWarning[];
}

const AIR_WATER_FAMILY = 'PAC_AIR_EAU_GROUPE_EXTERIEUR';

export function calculateAirWaterSizing(input: AirWaterSizingInput): AirWaterSizingResult {
  const warnings: EngineWarning[] = [];

  const baseTemp = resolveBaseTemperature(
    'AIR_EAU',
    input.department,
    input.climateZoneCode,
    input.climateTable,
    input.baseTempOverrideDeciC ?? null,
  );
  warnings.push(...baseTemp.warnings);

  const coefficient = resolveCoefficient('AIR_EAU', input.insulationLevel, input.coefficients);
  warnings.push(...coefficient.warnings);

  if (input.heatedAreaM2 === null || input.heatedAreaM2 <= 0) {
    warnings.push(
      warning(
        'SURFACE_CHAUFFEE_MANQUANTE',
        'BLOQUANT',
        'La surface chauffée par la PAC est indispensable au dimensionnement et à la note BAR-TH-171.',
      ),
    );
  }
  if (input.ceilingHeightCm === null || input.ceilingHeightCm <= 0) {
    warnings.push(
      warning(
        'HAUTEUR_SOUS_PLAFOND_MANQUANTE',
        'BLOQUANT',
        'La hauteur sous plafond est nécessaire au calcul du volume chauffé.',
      ),
    );
  }
  if (input.indoorSetpointC === null) {
    warnings.push(
      warning(
        'CONSIGNE_MANQUANTE',
        'BLOQUANT',
        "La température intérieure de consigne doit être renseignée : le CRM ne choisit pas de valeur par défaut.",
      ),
    );
  }
  if (input.flowTempC === null) {
    warnings.push(
      warning(
        'TEMPERATURE_DEPART_MANQUANTE',
        'ATTENTION',
        "La température de départ du réseau n'est pas renseignée : la puissance disponible de la machine ne peut pas être comparée aux conditions réelles.",
      ),
    );
  }
  if (!input.powerSupply) {
    warnings.push(
      warning(
        'ALIMENTATION_MANQUANTE',
        'BLOQUANT',
        "L'alimentation électrique (monophasé / triphasé) est nécessaire pour filtrer les références O-S / O-T.",
      ),
    );
  }

  // --------------------------- Calcul des déperditions ---------------------
  let volumeScaled: number | null = null;
  let heatLossW: number | null = null;
  let requiredPowerW: number | null = null;
  let deltaTK: number | null = null;

  if (
    input.heatedAreaM2 !== null &&
    input.heatedAreaM2 > 0 &&
    input.ceilingHeightCm !== null &&
    input.ceilingHeightCm > 0 &&
    input.indoorSetpointC !== null &&
    baseTemp.baseTempDeciC !== null &&
    coefficient.coefficientMilli !== null
  ) {
    volumeScaled = volumeM3Scaled(input.heatedAreaM2 * 100, input.ceilingHeightCm);
    const deltaTDeciK = input.indoorSetpointC * 10 - baseTemp.baseTempDeciC;
    deltaTK = deltaTDeciK / 10;
    if (deltaTDeciK <= 0) {
      warnings.push(
        warning(
          'DELTA_T_INCOHERENT',
          'BLOQUANT',
          `Écart de température incohérent : consigne ${input.indoorSetpointC} °C et température de base ${(baseTemp.baseTempDeciC / 10).toFixed(1)} °C.`,
        ),
      );
    } else {
      heatLossW = estimateHeatLossW(volumeScaled, coefficient.coefficientMilli, deltaTDeciK);
      requiredPowerW = Math.round(heatLossW * (1 + input.safetyMarginBps / 10_000));
    }
  }

  // ------------------------ Sélection dans le catalogue --------------------
  const eligible = input.catalog.filter(
    (product) =>
      product.family === AIR_WATER_FAMILY &&
      (input.powerSupply === null || product.powerSupply === input.powerSupply),
  );

  if (eligible.length === 0 && input.powerSupply) {
    warnings.push(
      warning(
        'CATALOGUE_VIDE',
        'BLOQUANT',
        `Aucune référence Air/Eau ${input.powerSupply === 'TRIPHASE' ? 'triphasée' : 'monophasée'} n'est active dans le catalogue. PARAMÉTRAGE / VALIDATION REQUIS.`,
      ),
    );
  }

  const candidates: AirWaterCandidate[] = eligible
    .map((product) => evaluateCandidate(product, requiredPowerW, baseTemp.baseTempDeciC, input.flowTempC))
    .sort((a, b) => {
      const pa = a.availablePowerW ?? a.product.heatingPowerW ?? Number.MAX_SAFE_INTEGER;
      const pb = b.availablePowerW ?? b.product.heatingPowerW ?? Number.MAX_SAFE_INTEGER;
      return pa - pb;
    });

  const suitable = candidates.filter((candidate) => candidate.suitable);
  const proposed = suitable[0] ?? null;

  if (requiredPowerW !== null && suitable.length === 0 && eligible.length > 0) {
    warnings.push(
      warning(
        'BESOIN_HORS_CATALOGUE',
        'BLOQUANT',
        `Besoin estimé à ${requiredPowerW} W : aucune référence du catalogue autorisé ne couvre ce besoin dans la configuration retenue. ${WARNING_VALIDATION_TECHNIQUE} — aucune machine n'est imposée.`,
      ),
    );
  }

  // La puissance disponible aux conditions réelles est la seule comparaison
  // valable pour la note opposable (§9.3). Sans point de performance saisi,
  // le moteur le dit explicitement au lieu de laisser croire à une conformité.
  const usesNominalOnly =
    proposed !== null && proposed.powerBasis !== 'PERFORMANCE_DOCUMENTEE';
  if (usesNominalOnly) {
    warnings.push(
      warning(
        'PUISSANCE_DISPONIBLE_NON_DOCUMENTEE',
        'BLOQUANT',
        `La puissance réellement disponible de la référence ${proposed.product.commercialRef} aux conditions retenues (Tbase / température de départ) n'est pas renseignée dans le catalogue. ${WARNING_VALIDATION_TECHNIQUE} — la comparaison porte uniquement sur la puissance nominale du modèle.`,
      ),
    );
  }

  const hasBlockingWarning = warnings.some((w) => w.level === 'BLOQUANT');
  const parametrageMissing = warnings.some((w) =>
    ['TBASE_NON_RENSEIGNEE', 'TBASE_INTROUVABLE', 'COEFFICIENT_NON_RENSEIGNE', 'COEFFICIENT_ABSENT'].includes(
      w.code,
    ),
  );

  const status: SizingStatus = parametrageMissing
    ? 'PARAMETRAGE_REQUIS'
    : hasBlockingWarning || proposed === null
      ? 'VALIDATION_TECHNIQUE_REQUISE'
      : 'CONFORME';

  return {
    status,
    method:
      'Pré-dimensionnement commercial simplifié — déperditions = volume chauffé × coefficient d\'isolation × (consigne intérieure moins température extérieure de base). Estimation : la note opposable BAR-TH-171 doit être validée et signée par le professionnel habilité.',
    assumptions: {
      heatedAreaM2: input.heatedAreaM2,
      ceilingHeightCm: input.ceilingHeightCm,
      volumeM3: volumeScaled === null ? null : volumeScaled / 100,
      insulationLevel: input.insulationLevel,
      coefficientMilli: coefficient.coefficientMilli,
      coefficientValidated: coefficient.source?.technicallyValidated ?? false,
      indoorSetpointC: input.indoorSetpointC,
      baseTempDeciC: baseTemp.baseTempDeciC,
      baseTempSource: baseTemp.source?.label ?? (input.baseTempOverrideDeciC != null ? 'Saisie manuelle' : null),
      baseTempValidated: baseTemp.source?.technicallyValidated ?? false,
      deltaTK,
      flowTempC: input.flowTempC,
      emitterType: input.emitterType,
      powerSupply: input.powerSupply,
      includesDomesticHotWater: input.includesDomesticHotWater,
      safetyMarginBps: input.safetyMarginBps,
    },
    heatLossW,
    requiredPowerW,
    candidates,
    proposedProduct: proposed?.product ?? null,
    warnings,
  };
}

function evaluateCandidate(
  product: ProductSnapshot,
  requiredPowerW: number | null,
  baseTempDeciC: number | null,
  flowTempC: number | null,
): AirWaterCandidate {
  let availablePowerW: number | null = null;
  let powerBasis: AirWaterCandidate['powerBasis'] = 'INCONNUE';

  const points = product.performancePoints ?? [];
  if (baseTempDeciC !== null && flowTempC !== null && points.length > 0) {
    const exact = points.find(
      (point) => point.outdoorTempDeciC === baseTempDeciC && point.flowTempC === flowTempC,
    );
    if (exact) {
      availablePowerW = exact.availablePowerW;
      powerBasis = 'PERFORMANCE_DOCUMENTEE';
    }
  }

  if (availablePowerW === null && product.heatingPowerW !== null) {
    availablePowerW = product.heatingPowerW;
    powerBasis = 'PUISSANCE_NOMINALE';
  }

  const coverageRatioBps =
    requiredPowerW !== null && requiredPowerW > 0 && availablePowerW !== null
      ? Math.round((availablePowerW / requiredPowerW) * 10_000)
      : null;

  const suitable =
    requiredPowerW !== null && availablePowerW !== null && availablePowerW >= requiredPowerW;

  const note =
    powerBasis === 'PERFORMANCE_DOCUMENTEE'
      ? `Puissance disponible documentée : ${availablePowerW} W aux conditions retenues.`
      : powerBasis === 'PUISSANCE_NOMINALE'
        ? `Comparaison sur la puissance nominale du modèle (${availablePowerW} W). Puissance disponible aux conditions retenues non documentée — VALIDATION TECHNIQUE REQUISE.`
        : 'Aucune puissance connue pour cette référence.';

  return { product, availablePowerW, powerBasis, coverageRatioBps, suitable, note };
}
