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
import {
  alimentationCompatible,
  choisirPointFonctionnement,
  verifierDepartAuFroid,
  type TypeEmetteur,
} from './point-fonctionnement';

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
  /**
   * Coefficient G saisi directement par le commercial ou le technicien,
   * en W/(m³·K) × 1000. Prime sur le coefficient déduit du niveau d'isolation.
   */
  coefficientOverrideMilli?: number | null;
  /**
   * Couverture minimale attendue de la puissance disponible sur le besoin,
   * en points de base (11000 = 110 %). En dessous, le résultat est signalé
   * comme proche d'une limite nécessitant une expertise.
   * null = seuil non paramétré, aucune alerte de marge.
   */
  coverageAlertBps?: number | null;
  climateTable: readonly ClimateBaseTemperatureSnapshot[];
  coefficients: readonly SizingCoefficientSnapshot[];
  /** Catalogue autorisé : groupes extérieurs Air/Eau actifs. */
  catalog: readonly ProductSnapshot[];
}

export interface AirWaterCandidate {
  product: ProductSnapshot;
  /** Puissance disponible au point de comparaison retenu, si documentée. */
  availablePowerW: number | null;
  /** COP au point retenu, × 100. */
  cop: number | null;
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
    /** Point de performance constructeur retenu pour la comparaison. */
    comparisonFlowTempC: number;
    comparisonJustification: string;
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

  // Le coefficient G peut être saisi directement ; sinon il vient du niveau
  // d'isolation paramétré par le référent technique.
  const coefficientSaisi = input.coefficientOverrideMilli ?? null;
  const coefficient =
    coefficientSaisi !== null
      ? {
          coefficientMilli: coefficientSaisi,
          source: null,
          warnings: [
            warning(
              'COEFFICIENT_SAISI',
              'ATTENTION',
              `Coefficient G saisi manuellement (${(coefficientSaisi / 1000).toFixed(2).replace('.', ',')} W/(m³·K)). Il doit être justifié par le professionnel signataire de la note.`,
            ),
          ],
        }
      : resolveCoefficient('AIR_EAU', input.insulationLevel, input.coefficients);
  warnings.push(...coefficient.warnings);

  // Point de comparaison constructeur : A-7/W35 ou A-7/W55.
  const point = choisirPointFonctionnement(input.emitterType as TypeEmetteur | null, input.flowTempC);
  warnings.push(...point.warnings);
  warnings.push(...verifierDepartAuFroid(input.flowTempC, baseTemp.baseTempDeciC));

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
  if (input.flowTempC === null && !input.emitterType) {
    warnings.push(
      warning(
        'TEMPERATURE_DEPART_MANQUANTE',
        'BLOQUANT',
        "Renseignez la température de départ nécessaire ou le type d'émetteurs : sans elle, le point de comparaison constructeur ne peut pas être choisi.",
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
          `Écart de température incohérent : consigne ${input.indoorSetpointC} °C et température de base ${(baseTemp.baseTempDeciC / 10).toFixed(1).replace('.', ',')} °C.`,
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
      (input.powerSupply === null || alimentationCompatible(input.powerSupply, product.powerSupply)),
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
    .map((product) => evaluateCandidate(product, requiredPowerW, baseTemp.baseTempDeciC, point.flowTempC))
    .sort((a, b) => {
      const pa = a.availablePowerW ?? Number.MAX_SAFE_INTEGER;
      const pb = b.availablePowerW ?? Number.MAX_SAFE_INTEGER;
      if (pa !== pb) return pa - pb;
      // À puissance égale, on retient la machine dont l'alimentation
      // correspond à celle du logement.
      const aMatch = a.product.powerSupply === input.powerSupply ? 0 : 1;
      const bMatch = b.product.powerSupply === input.powerSupply ? 0 : 1;
      return aMatch - bMatch;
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
  // valable (§4 : « Ne jamais sélectionner une PAC uniquement sur sa puissance
  // nominale commerciale »). Sans point documenté, le moteur le dit.
  const usesNominalOnly =
    proposed !== null && proposed.powerBasis !== 'PERFORMANCE_DOCUMENTEE';
  if (usesNominalOnly) {
    warnings.push(
      warning(
        'PUISSANCE_DISPONIBLE_NON_DOCUMENTEE',
        'BLOQUANT',
        `La puissance disponible de ${proposed.product.commercialRef} au point A-7/W${point.flowTempC} n'est pas renseignée au catalogue. ${WARNING_VALIDATION_TECHNIQUE} — la comparaison ne peut pas porter sur la seule puissance nominale.`,
      ),
    );
  }

  // Résultat proche d'une limite : le seuil est paramétrable, jamais présumé.
  if (
    proposed !== null &&
    !usesNominalOnly &&
    input.coverageAlertBps != null &&
    proposed.coverageRatioBps !== null &&
    proposed.coverageRatioBps < input.coverageAlertBps
  ) {
    warnings.push(
      warning(
        'MARGE_FAIBLE',
        'ATTENTION',
        `La référence ${proposed.product.commercialRef} couvre le besoin à ${(proposed.coverageRatioBps / 100).toFixed(0)} %, en dessous de la couverture minimale attendue de ${(input.coverageAlertBps / 100).toFixed(0)} %. ${WARNING_VALIDATION_TECHNIQUE} — résultat proche d'une limite.`,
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
      "Déperditions = volume chauffé x coefficient G x (température intérieure souhaitée moins température extérieure de référence). La référence est ensuite retenue en comparant le besoin à la puissance DISPONIBLE du modèle Bosch au point de performance constructeur, jamais à sa puissance nominale. La note opposable BAR-TH-171 doit être validée et signée par le professionnel habilité.",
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
      comparisonFlowTempC: point.flowTempC,
      comparisonJustification: point.justification,
    },
    heatLossW,
    requiredPowerW,
    candidates,
    proposedProduct: proposed?.product ?? null,
    warnings,
  };
}

/**
 * Compare une référence au besoin, au point de performance constructeur retenu.
 * Aucune interpolation : soit le point existe au catalogue, soit le moteur le
 * signale et refuse de conclure.
 */
function evaluateCandidate(
  product: ProductSnapshot,
  requiredPowerW: number | null,
  baseTempDeciC: number | null,
  comparisonFlowTempC: number,
): AirWaterCandidate {
  let availablePowerW: number | null = null;
  let cop: number | null = null;
  let powerBasis: AirWaterCandidate['powerBasis'] = 'INCONNUE';

  const points = product.performancePoints ?? [];
  const exact = points.find(
    (point) =>
      (baseTempDeciC === null || point.outdoorTempDeciC === baseTempDeciC) &&
      point.flowTempC === comparisonFlowTempC,
  );

  // À défaut du point exact à la Tbase du chantier, le point normalisé A-7
  // reste la référence constructeur publiée pour cette température de départ.
  const normalise = exact ?? points.find((point) => point.outdoorTempDeciC === -70 && point.flowTempC === comparisonFlowTempC);

  if (normalise) {
    availablePowerW = normalise.availablePowerW;
    cop = normalise.cop ?? null;
    powerBasis = 'PERFORMANCE_DOCUMENTEE';
  } else if (product.heatingPowerW !== null) {
    availablePowerW = product.heatingPowerW;
    powerBasis = 'PUISSANCE_NOMINALE';
  }

  const coverageRatioBps =
    requiredPowerW !== null && requiredPowerW > 0 && availablePowerW !== null
      ? Math.round((availablePowerW / requiredPowerW) * 10_000)
      : null;

  const suitable =
    requiredPowerW !== null && availablePowerW !== null && availablePowerW >= requiredPowerW;

  const conditions = `A-7/W${comparisonFlowTempC}`;
  const note =
    powerBasis === 'PERFORMANCE_DOCUMENTEE'
      ? `${(availablePowerW! / 1000).toFixed(2).replace('.', ',')} kW disponibles à ${conditions}${cop ? ` · COP ${(cop / 100).toFixed(2).replace('.', ',')}` : ''}${
          exact ? '' : ' (point constructeur normalisé)'
        }.`
      : powerBasis === 'PUISSANCE_NOMINALE'
        ? `Aucune performance documentée à ${conditions} : comparaison impossible sur la seule puissance nominale (${availablePowerW} W). VALIDATION TECHNIQUE REQUISE.`
        : 'Aucune puissance connue pour cette référence.';

  return { product, availablePowerW, cop, powerBasis, coverageRatioBps, suitable, note };
}
