/**
 * Éléments communs aux deux moteurs de dimensionnement.
 *
 * GARDE-FOU CENTRAL : aucune valeur technique n'est choisie arbitrairement.
 * Une température de base ou un coefficient d'isolation non renseigné ou non
 * validé par le référent technique déclenche « PARAMÉTRAGE / VALIDATION
 * REQUIS », jamais une valeur par défaut inventée.
 */

import type { EngineWarning, InsulationLevel, SystemType } from './types';
import { warning } from './types';

export type SizingStatus = 'CONFORME' | 'VALIDATION_TECHNIQUE_REQUISE' | 'PARAMETRAGE_REQUIS';

export interface ClimateBaseTemperatureSnapshot {
  id: string;
  code: string;
  label: string;
  departments: string[];
  /** Tbase en °C × 10 ; null = valeur non fournie. */
  baseTempDeciC: number | null;
  technicallyValidated: boolean;
  allowedForAirWater: boolean;
  allowedForAirAir: boolean;
  sourceReference?: string | null;
}

export interface SizingCoefficientSnapshot {
  id: string;
  systemType: SystemType;
  insulationLevel: InsulationLevel;
  /** Coefficient G en W/(m³·K) × 1000 ; null = valeur non fournie. */
  coefficientMilli: number | null;
  technicallyValidated: boolean;
  sourceReference?: string | null;
}

export interface ProductPerformanceSnapshot {
  outdoorTempDeciC: number;
  flowTempC: number;
  availablePowerW: number;
  cop?: number | null;
  sourceDocument?: string | null;
}

export interface ProductSnapshot {
  id: string;
  family: string;
  brand: string;
  range: string;
  model: string;
  commercialRef: string;
  articleCode?: string | null;
  heatingPowerW: number | null;
  coolingPowerW: number | null;
  powerSupply: 'MONOPHASE' | 'TRIPHASE' | null;
  refrigerant?: string | null;
  maxIndoorUnits?: number | null;
  sourceDocument?: string | null;
  sourceVersion?: string | null;
  performancePoints?: ProductPerformanceSnapshot[];
}

/**
 * Déperditions estimées, méthode simplifiée commune :
 *   P (W) = Volume (m³) × G (W/m³·K) × ΔT (K)
 *
 * @param volumeCm3Scaled volume en m³ × 100 (pour conserver les décimales)
 * @param coefficientMilli coefficient G × 1000
 * @param deltaTDeciK écart de température en K × 10
 * @returns puissance en watts, arrondie à l'entier
 */
export function estimateHeatLossW(
  volumeM3Scaled: number,
  coefficientMilli: number,
  deltaTDeciK: number,
): number {
  // (volume/100) × (coeff/1000) × (ΔT/10) = volume × coeff × ΔT / 1 000 000
  return Math.round((volumeM3Scaled * coefficientMilli * deltaTDeciK) / 1_000_000);
}

/** Volume en m³ × 100, à partir d'une surface m² × 100 et d'une hauteur en cm. */
export function volumeM3Scaled(areaM2Scaled: number, ceilingHeightCm: number): number {
  return Math.round((areaM2Scaled * ceilingHeightCm) / 100);
}

export interface ResolvedBaseTemperature {
  baseTempDeciC: number | null;
  source: ClimateBaseTemperatureSnapshot | null;
  warnings: EngineWarning[];
}

/**
 * Résout la température extérieure de base applicable.
 *
 * Pour l'Air/Eau (note opposable BAR-TH-171), la table doit être explicitement
 * autorisée ET validée techniquement. Les valeurs simplifiées H1/H2/H3 issues
 * d'un guide commercial ne sont PAS une Tbase réglementaire : le cahier des
 * charges l'interdit explicitement (§10).
 */
export function resolveBaseTemperature(
  systemType: SystemType,
  department: string | null,
  climateZoneCode: string | null,
  table: readonly ClimateBaseTemperatureSnapshot[],
  overrideDeciC: number | null,
): ResolvedBaseTemperature {
  const warnings: EngineWarning[] = [];

  if (overrideDeciC !== null) {
    return {
      baseTempDeciC: overrideDeciC,
      source: null,
      warnings: [
        warning(
          'TBASE_SAISIE_MANUELLEMENT',
          'ATTENTION',
          `Température de base saisie manuellement (${(overrideDeciC / 10).toFixed(1).replace('.', ',')} °C). Elle doit être justifiée par le professionnel signataire de la note.`,
        ),
      ],
    };
  }

  const usable = table.filter((row) =>
    systemType === 'AIR_EAU' ? row.allowedForAirWater : row.allowedForAirAir,
  );

  const byZone = climateZoneCode ? usable.find((row) => row.code === climateZoneCode) : undefined;
  const byDepartment = department
    ? usable.find((row) => row.departments.includes(department))
    : undefined;
  const match = byZone ?? byDepartment ?? null;

  if (!match) {
    warnings.push(
      warning(
        'TBASE_INTROUVABLE',
        'BLOQUANT',
        systemType === 'AIR_EAU'
          ? "Aucune table de température extérieure de base validée n'est disponible pour ce département. PARAMÉTRAGE / VALIDATION REQUIS avant d'établir une note de dimensionnement."
          : "Aucune zone climatique n'est paramétrée pour ce département. PARAMÉTRAGE / VALIDATION REQUIS.",
      ),
    );
    return { baseTempDeciC: null, source: null, warnings };
  }

  if (match.baseTempDeciC === null) {
    warnings.push(
      warning(
        'TBASE_NON_RENSEIGNEE',
        'BLOQUANT',
        `La zone « ${match.label} » existe mais sa température de base n'est pas renseignée. PARAMÉTRAGE / VALIDATION REQUIS.`,
      ),
    );
    return { baseTempDeciC: null, source: match, warnings };
  }

  if (systemType === 'AIR_EAU' && !match.technicallyValidated) {
    warnings.push(
      warning(
        'TBASE_NON_VALIDEE',
        'BLOQUANT',
        `La température de base de la zone « ${match.label} » n'a pas été validée par le référent technique. VALIDATION TECHNIQUE REQUISE avant émission d'une note opposable.`,
      ),
    );
  }

  return { baseTempDeciC: match.baseTempDeciC, source: match, warnings };
}

export interface ResolvedCoefficient {
  coefficientMilli: number | null;
  source: SizingCoefficientSnapshot | null;
  warnings: EngineWarning[];
}

export function resolveCoefficient(
  systemType: SystemType,
  insulationLevel: InsulationLevel | null,
  coefficients: readonly SizingCoefficientSnapshot[],
): ResolvedCoefficient {
  const warnings: EngineWarning[] = [];

  if (!insulationLevel || insulationLevel === 'INCONNU') {
    warnings.push(
      warning(
        'ISOLATION_NON_RENSEIGNEE',
        'BLOQUANT',
        "Le niveau d'isolation du logement doit être renseigné pour estimer les déperditions.",
      ),
    );
    return { coefficientMilli: null, source: null, warnings };
  }

  const match = coefficients.find(
    (row) => row.systemType === systemType && row.insulationLevel === insulationLevel,
  );

  if (!match) {
    warnings.push(
      warning(
        'COEFFICIENT_ABSENT',
        'BLOQUANT',
        `Aucun coefficient de déperdition n'est paramétré pour un niveau d'isolation « ${insulationLevel} ». PARAMÉTRAGE / VALIDATION REQUIS.`,
      ),
    );
    return { coefficientMilli: null, source: null, warnings };
  }

  if (match.coefficientMilli === null) {
    warnings.push(
      warning(
        'COEFFICIENT_NON_RENSEIGNE',
        'BLOQUANT',
        `Le coefficient de déperdition pour « ${insulationLevel} » existe mais n'est pas renseigné. PARAMÉTRAGE / VALIDATION REQUIS — le CRM ne choisit aucune valeur par défaut.`,
      ),
    );
    return { coefficientMilli: null, source: match, warnings };
  }

  if (!match.technicallyValidated) {
    warnings.push(
      warning(
        'COEFFICIENT_NON_VALIDE',
        systemType === 'AIR_EAU' ? 'BLOQUANT' : 'ATTENTION',
        `Le coefficient de déperdition pour « ${insulationLevel} » n'a pas été validé par le référent technique. VALIDATION TECHNIQUE REQUISE.`,
      ),
    );
  }

  return { coefficientMilli: match.coefficientMilli, source: match, warnings };
}
