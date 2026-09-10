/**
 * MOTEUR DE DIMENSIONNEMENT PAC AIR/AIR (cahier des charges §10).
 *
 * Règle métier V1 (source : guide Mon Kit Solaire communiqué par le donneur
 * d'ordre — RÈGLE MÉTIER de pré-dimensionnement, PAS une norme) :
 *   Volume        = surface de la pièce × hauteur sous plafond
 *   Déperditions  = volume x coefficient d'isolation x écart de température
 *   Marge         ≈ +20 % pour tenir compte de la baisse de performance au froid
 *
 * Catalogue autorisé STRICTEMENT limité à :
 *   1 split          -> Bosch Climate 3000i
 *   2 à 5 splits     -> Bosch Climate 5000 M + unités intérieures compatibles
 *
 * Aucune autre gamme Bosch ne doit être proposée.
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
} from './types';

export const AIR_AIR_MAX_SPLITS = 5;

export interface RoomInput {
  id: string;
  name: string;
  /** Surface en m² × 100 (2350 = 23,50 m²). */
  areaM2Scaled: number;
  ceilingHeightCm: number;
  insulationLevel: InsulationLevel | null;
  /** Unité intérieure imposée par le commercial (prime sur la proposition). */
  selectedProductId?: string | null;
}

export interface AirAirSizingInput {
  department: string | null;
  climateZoneCode: string | null;
  /** Niveau d'isolation par défaut du logement, si la pièce n'en précise pas. */
  defaultInsulationLevel: InsulationLevel | null;
  indoorSetpointC: number | null;
  baseTempOverrideDeciC?: number | null;
  /** Marge appliquée à la puissance calculée, en points de base (2000 = +20 %). */
  marginBps: number;
  rooms: readonly RoomInput[];
  climateTable: readonly ClimateBaseTemperatureSnapshot[];
  coefficients: readonly SizingCoefficientSnapshot[];
  /** Catalogue Air/Air actif (mono-splits, groupes multi-split, unités intérieures). */
  catalog: readonly ProductSnapshot[];
  /** Compatibilités groupe extérieur -> unités intérieures. */
  compatibilities: readonly { parentId: string; childId: string }[];
}

export interface RoomSizingResult {
  roomId: string;
  roomName: string;
  volumeM3: number | null;
  computedPowerW: number | null;
  requiredPowerW: number | null;
  proposedProduct: ProductSnapshot | null;
  selectedProduct: ProductSnapshot | null;
  status: SizingStatus;
  note: string;
}

export interface AirAirSizingResult {
  status: SizingStatus;
  method: string;
  assumptions: {
    indoorSetpointC: number | null;
    baseTempDeciC: number | null;
    baseTempSource: string | null;
    deltaTK: number | null;
    marginBps: number;
    splitCount: number;
    coefficientMilli: number | null;
  };
  rooms: RoomSizingResult[];
  totalRequiredPowerW: number | null;
  /** Configuration retenue : mono-split ou groupe multi-split. */
  configuration: 'MONO_SPLIT' | 'MULTI_SPLIT' | null;
  proposedOutdoorUnit: ProductSnapshot | null;
  /** Code de règle tarifaire suggéré pour un mono-split, si identifiable. */
  suggestedMonoSplitPriceCode: string | null;
  warnings: EngineWarning[];
  /** Empêche une validation accidentelle en cas d'incompatibilité. */
  compatibilityBlocked: boolean;
}

const FAMILY_MONOSPLIT = 'PAC_AIR_AIR_MONOSPLIT';
const FAMILY_OUTDOOR = 'PAC_AIR_AIR_GROUPE_EXTERIEUR';
const FAMILY_INDOOR = 'PAC_AIR_AIR_UNITE_INTERIEURE';

export function calculateAirAirSizing(input: AirAirSizingInput): AirAirSizingResult {
  const warnings: EngineWarning[] = [];
  const splitCount = input.rooms.length;

  if (splitCount === 0) {
    warnings.push(
      warning('AUCUNE_PIECE', 'BLOQUANT', 'Ajoutez au moins une pièce à climatiser pour lancer le dimensionnement.'),
    );
  }
  if (splitCount > AIR_AIR_MAX_SPLITS) {
    warnings.push(
      warning(
        'TROP_DE_SPLITS',
        'BLOQUANT',
        `La V1 couvre 1 à ${AIR_AIR_MAX_SPLITS} splits. ${splitCount} pièces ont été saisies : ${WARNING_VALIDATION_TECHNIQUE}.`,
      ),
    );
  }

  const baseTemp = resolveBaseTemperature(
    'AIR_AIR',
    input.department,
    input.climateZoneCode,
    input.climateTable,
    input.baseTempOverrideDeciC ?? null,
  );
  warnings.push(...baseTemp.warnings);

  if (input.indoorSetpointC === null) {
    warnings.push(
      warning(
        'CONSIGNE_MANQUANTE',
        'BLOQUANT',
        'La température intérieure de consigne doit être renseignée.',
      ),
    );
  }

  const deltaTDeciK =
    input.indoorSetpointC !== null && baseTemp.baseTempDeciC !== null
      ? input.indoorSetpointC * 10 - baseTemp.baseTempDeciC
      : null;

  const indoorUnits = input.catalog.filter((p) => p.family === FAMILY_INDOOR);
  const monoSplits = input.catalog.filter((p) => p.family === FAMILY_MONOSPLIT);
  const outdoorGroups = input.catalog.filter((p) => p.family === FAMILY_OUTDOOR);

  let firstCoefficient: number | null = null;
  const roomResults: RoomSizingResult[] = [];

  for (const room of input.rooms) {
    const insulation = room.insulationLevel ?? input.defaultInsulationLevel;
    const coefficient = resolveCoefficient('AIR_AIR', insulation, input.coefficients);
    for (const w of coefficient.warnings) {
      // On ne duplique pas la même alerte pour chaque pièce.
      if (!warnings.some((existing) => existing.code === w.code)) warnings.push(w);
    }
    if (firstCoefficient === null) firstCoefficient = coefficient.coefficientMilli;

    let volumeScaled: number | null = null;
    let computedPowerW: number | null = null;
    let requiredPowerW: number | null = null;

    if (
      room.areaM2Scaled > 0 &&
      room.ceilingHeightCm > 0 &&
      deltaTDeciK !== null &&
      deltaTDeciK > 0 &&
      coefficient.coefficientMilli !== null
    ) {
      volumeScaled = volumeM3Scaled(room.areaM2Scaled, room.ceilingHeightCm);
      computedPowerW = estimateHeatLossW(volumeScaled, coefficient.coefficientMilli, deltaTDeciK);
      requiredPowerW = Math.round(computedPowerW * (1 + input.marginBps / 10_000));
    }

    // Sélection de l'unité intérieure : la plus petite qui couvre le besoin.
    const pool = splitCount === 1 ? monoSplits : indoorUnits;
    const proposed =
      requiredPowerW !== null
        ? [...pool]
            .filter((p) => p.heatingPowerW !== null && p.heatingPowerW >= requiredPowerW)
            .sort((a, b) => (a.heatingPowerW ?? 0) - (b.heatingPowerW ?? 0))[0] ?? null
        : null;

    const selected = room.selectedProductId
      ? input.catalog.find((p) => p.id === room.selectedProductId) ?? null
      : null;

    let status: SizingStatus = 'CONFORME';
    let note = '';

    if (requiredPowerW === null) {
      status = coefficient.coefficientMilli === null ? 'PARAMETRAGE_REQUIS' : 'VALIDATION_TECHNIQUE_REQUISE';
      note = 'Données insuffisantes pour calculer le besoin de cette pièce.';
    } else if (pool.length === 0) {
      status = 'PARAMETRAGE_REQUIS';
      note =
        splitCount === 1
          ? "Aucun mono-split Climate 3000i actif dans le catalogue. PARAMÉTRAGE / VALIDATION REQUIS."
          : "Aucune unité intérieure compatible Climate 5000 M n'est renseignée dans le catalogue produits. PARAMÉTRAGE / VALIDATION REQUIS — les références d'unités intérieures multi-split doivent être saisies avant de chiffrer.";
      if (!warnings.some((w) => w.code === 'UNITES_INTERIEURES_ABSENTES')) {
        warnings.push(warning('UNITES_INTERIEURES_ABSENTES', 'BLOQUANT', note));
      }
    } else if (!proposed) {
      status = 'VALIDATION_TECHNIQUE_REQUISE';
      note = `Besoin estimé à ${requiredPowerW} W : aucune unité du catalogue autorisé ne couvre cette pièce. ${WARNING_VALIDATION_TECHNIQUE}.`;
      if (!warnings.some((w) => w.code === 'PIECE_HORS_CATALOGUE')) {
        warnings.push(warning('PIECE_HORS_CATALOGUE', 'BLOQUANT', note));
      }
    } else {
      note = `Besoin estimé ${computedPowerW} W, retenu ${requiredPowerW} W avec marge de ${(input.marginBps / 100).toFixed(0)} %.`;
    }

    // Une sélection manuelle sous-dimensionnée doit être signalée sans être bloquée.
    if (selected && requiredPowerW !== null && (selected.heatingPowerW ?? 0) < requiredPowerW) {
      warnings.push(
        warning(
          'UNITE_SELECTIONNEE_SOUS_DIMENSIONNEE',
          'ATTENTION',
          `Pièce « ${room.name} » : l'unité ${selected.commercialRef} (${selected.heatingPowerW ?? 0} W) est inférieure au besoin estimé de ${requiredPowerW} W.`,
        ),
      );
    }

    roomResults.push({
      roomId: room.id,
      roomName: room.name,
      volumeM3: volumeScaled === null ? null : volumeScaled / 100,
      computedPowerW,
      requiredPowerW,
      proposedProduct: proposed,
      selectedProduct: selected,
      status,
      note,
    });
  }

  const retained = roomResults.map((r) => r.selectedProduct ?? r.proposedProduct);
  const totalRequiredPowerW = roomResults.every((r) => r.requiredPowerW !== null)
    ? roomResults.reduce((sum, r) => sum + (r.requiredPowerW ?? 0), 0)
    : null;

  // ------------------- Configuration et groupe extérieur -------------------
  let configuration: AirAirSizingResult['configuration'] = null;
  let proposedOutdoorUnit: ProductSnapshot | null = null;
  let suggestedMonoSplitPriceCode: string | null = null;
  let compatibilityBlocked = false;

  if (splitCount === 1) {
    configuration = 'MONO_SPLIT';
    const unit = retained[0] ?? null;
    proposedOutdoorUnit = unit;
    if (unit && unit.family !== FAMILY_MONOSPLIT) {
      compatibilityBlocked = true;
      warnings.push(
        warning(
          'MONOSPLIT_HORS_GAMME',
          'BLOQUANT',
          `Configuration 1 split : seule la gamme Bosch Climate 3000i est autorisée en V1. La référence ${unit.commercialRef} n'en fait pas partie.`,
        ),
      );
    }
    // Le rattachement tarif <-> référence est porté par les règles de prix
    // (condition `articleCode`), jamais deviné ici.
    suggestedMonoSplitPriceCode = null;
  } else if (splitCount >= 2 && splitCount <= AIR_AIR_MAX_SPLITS) {
    configuration = 'MULTI_SPLIT';

    if (outdoorGroups.length === 0) {
      warnings.push(
        warning(
          'GROUPES_MULTISPLIT_ABSENTS',
          'BLOQUANT',
          "Aucun groupe extérieur Climate 5000 M actif dans le catalogue. PARAMÉTRAGE / VALIDATION REQUIS.",
        ),
      );
    } else if (totalRequiredPowerW !== null) {
      const compatible = outdoorGroups
        .filter((group) => (group.maxIndoorUnits ?? 0) >= splitCount)
        .filter((group) => (group.heatingPowerW ?? 0) >= totalRequiredPowerW)
        .sort((a, b) => (a.heatingPowerW ?? 0) - (b.heatingPowerW ?? 0));

      proposedOutdoorUnit = compatible[0] ?? null;

      if (!proposedOutdoorUnit) {
        compatibilityBlocked = true;
        warnings.push(
          warning(
            'GROUPE_INCOMPATIBLE',
            'BLOQUANT',
            `Aucun groupe Climate 5000 M ne raccorde ${splitCount} unités intérieures pour un besoin total de ${totalRequiredPowerW} W. ${WARNING_VALIDATION_TECHNIQUE} — la configuration ne peut pas être validée en l'état.`,
          ),
        );
      } else {
        // Vérification explicite de la compatibilité déclarée au catalogue.
        const declared = input.compatibilities.filter((c) => c.parentId === proposedOutdoorUnit!.id);
        if (declared.length > 0) {
          for (const result of roomResults) {
            const unit = result.selectedProduct ?? result.proposedProduct;
            if (unit && !declared.some((c) => c.childId === unit.id)) {
              compatibilityBlocked = true;
              warnings.push(
                warning(
                  'UNITE_NON_COMPATIBLE',
                  'BLOQUANT',
                  `L'unité intérieure ${unit.commercialRef} (pièce « ${result.roomName} ») n'est pas déclarée compatible avec le groupe ${proposedOutdoorUnit!.commercialRef}. La configuration ne peut pas être validée.`,
                ),
              );
            }
          }
        } else {
          warnings.push(
            warning(
              'COMPATIBILITES_NON_RENSEIGNEES',
              'ATTENTION',
              `Aucune compatibilité n'est déclarée au catalogue pour le groupe ${proposedOutdoorUnit.commercialRef}. PARAMÉTRAGE / VALIDATION REQUIS pour sécuriser la configuration.`,
            ),
          );
        }
      }
    }
  }

  const hasBlockingWarning = warnings.some((w) => w.level === 'BLOQUANT');
  const parametrageMissing = warnings.some((w) =>
    [
      'COEFFICIENT_NON_RENSEIGNE',
      'COEFFICIENT_ABSENT',
      'TBASE_NON_RENSEIGNEE',
      'TBASE_INTROUVABLE',
      'UNITES_INTERIEURES_ABSENTES',
      'GROUPES_MULTISPLIT_ABSENTS',
    ].includes(w.code),
  );

  const status: SizingStatus = parametrageMissing
    ? 'PARAMETRAGE_REQUIS'
    : hasBlockingWarning
      ? 'VALIDATION_TECHNIQUE_REQUISE'
      : 'CONFORME';

  return {
    status,
    method:
      "Pré-dimensionnement pièce par pièce (règle métier V1) : volume x coefficient d'isolation x écart de température, majoré de la marge paramétrée pour tenir compte de la baisse de performance au froid. Estimation commerciale, pas une note normative.",
    assumptions: {
      indoorSetpointC: input.indoorSetpointC,
      baseTempDeciC: baseTemp.baseTempDeciC,
      baseTempSource: baseTemp.source?.label ?? null,
      deltaTK: deltaTDeciK === null ? null : deltaTDeciK / 10,
      marginBps: input.marginBps,
      splitCount,
      coefficientMilli: firstCoefficient,
    },
    rooms: roomResults,
    totalRequiredPowerW,
    configuration,
    proposedOutdoorUnit,
    suggestedMonoSplitPriceCode,
    warnings,
    compatibilityBlocked,
  };
}
