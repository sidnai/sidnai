/**
 * Choix du POINT DE FONCTIONNEMENT servant à comparer le besoin thermique aux
 * performances Bosch.
 *
 * Règle du cahier des charges (§4) :
 *  - radiateurs demandant une température d'eau élevée -> A-7/W55 ;
 *  - plancher chauffant / basse température -> A-7/W35.
 *
 * « Ne jamais sélectionner une PAC uniquement sur sa puissance nominale
 * commerciale. » Le moteur ne compare donc jamais à autre chose qu'un point
 * documenté par le constructeur, et n'interpole JAMAIS entre deux points :
 * en cas de doute il retient le point le plus exigeant et le dit.
 */

import { warning, type EngineWarning } from './types';

/** Points documentés par le constructeur pour la gamme autorisée. */
export const POINT_BASSE_TEMPERATURE = 35;
export const POINT_HAUTE_TEMPERATURE = 55;

/** Température de départ maximale de la gamme Compress 3800i AW. */
export const DEPART_MAX_C = 75;
/** Au-delà de ce froid extérieur, le constructeur annonce 70 °C de départ. */
export const DEPART_MAX_GRAND_FROID_C = 70;
export const SEUIL_GRAND_FROID_DECI_C = -100;

export type TypeEmetteur =
  | 'RADIATEURS_HAUTE_TEMPERATURE'
  | 'RADIATEURS_BASSE_TEMPERATURE'
  | 'PLANCHER_CHAUFFANT'
  | 'VENTILO_CONVECTEURS'
  | 'MIXTE'
  | 'AUCUN';

export interface PointRetenu {
  /** Température de départ du point de comparaison : 35 ou 55 °C. */
  flowTempC: number;
  /** Explication reprise telle quelle dans la note de dimensionnement. */
  justification: string;
  warnings: EngineWarning[];
}

/**
 * Détermine le point de comparaison à partir de la température de départ
 * nécessaire quand elle est connue, sinon du type d'émetteurs.
 */
export function choisirPointFonctionnement(
  emitterType: TypeEmetteur | string | null,
  flowTempC: number | null,
): PointRetenu {
  const warnings: EngineWarning[] = [];

  if (flowTempC !== null) {
    if (flowTempC > DEPART_MAX_C) {
      warnings.push(
        warning(
          'DEPART_HORS_PLAGE',
          'BLOQUANT',
          `Température de départ nécessaire de ${flowTempC} °C : la gamme Compress 3800i AW est limitée à ${DEPART_MAX_C} °C. VALIDATION TECHNIQUE REQUISE — aucune référence ne peut être retenue.`,
        ),
      );
      return { flowTempC: POINT_HAUTE_TEMPERATURE, justification: 'Départ hors plage constructeur.', warnings };
    }

    if (flowTempC <= POINT_BASSE_TEMPERATURE) {
      return {
        flowTempC: POINT_BASSE_TEMPERATURE,
        justification: `Départ nécessaire ${flowTempC} °C : comparaison au point basse température A-7/W35.`,
        warnings,
      };
    }

    if (flowTempC >= POINT_HAUTE_TEMPERATURE) {
      return {
        flowTempC: POINT_HAUTE_TEMPERATURE,
        justification: `Départ nécessaire ${flowTempC} °C : comparaison au point haute température A-7/W55.`,
        warnings,
      };
    }

    // Entre 36 et 54 °C, aucun point n'est documenté. On n'interpole pas :
    // on retient le point le plus exigeant, ce qui va dans le sens de la
    // sécurité, et on le signale explicitement.
    warnings.push(
      warning(
        'POINT_INTERMEDIAIRE',
        'ATTENTION',
        `Départ nécessaire de ${flowTempC} °C : aucun point de performance n'est documenté entre 35 et 55 °C. La comparaison est faite au point le plus exigeant (A-7/W55), sans interpolation.`,
      ),
    );
    return {
      flowTempC: POINT_HAUTE_TEMPERATURE,
      justification: `Départ nécessaire ${flowTempC} °C : comparaison au point A-7/W55, le plus exigeant, sans interpolation.`,
      warnings,
    };
  }

  // Sans température de départ, le type d'émetteurs décide.
  switch (emitterType) {
    case 'PLANCHER_CHAUFFANT':
      return {
        flowTempC: POINT_BASSE_TEMPERATURE,
        justification: 'Plancher chauffant : comparaison au point basse température A-7/W35.',
        warnings,
      };
    case 'RADIATEURS_HAUTE_TEMPERATURE':
      return {
        flowTempC: POINT_HAUTE_TEMPERATURE,
        justification: 'Radiateurs haute température : comparaison au point A-7/W55.',
        warnings,
      };
    case 'MIXTE':
      // Un réseau mixte doit satisfaire l'émetteur le plus exigeant.
      return {
        flowTempC: POINT_HAUTE_TEMPERATURE,
        justification:
          'Réseau mixte : le réseau doit satisfaire l’émetteur le plus exigeant, comparaison au point A-7/W55.',
        warnings,
      };
    case 'RADIATEURS_BASSE_TEMPERATURE':
    case 'VENTILO_CONVECTEURS':
      warnings.push(
        warning(
          'DEPART_NON_RENSEIGNE',
          'ATTENTION',
          "La température de départ nécessaire n'est pas renseignée. La comparaison est faite au point le plus exigeant (A-7/W55) ; renseignez-la pour affiner la sélection.",
        ),
      );
      return {
        flowTempC: POINT_HAUTE_TEMPERATURE,
        justification:
          'Température de départ non renseignée : comparaison au point le plus exigeant A-7/W55.',
        warnings,
      };
    default:
      warnings.push(
        warning(
          'EMETTEURS_NON_RENSEIGNES',
          'BLOQUANT',
          "Le type d'émetteurs et la température de départ ne sont pas renseignés : le point de comparaison ne peut pas être déterminé.",
        ),
      );
      return {
        flowTempC: POINT_HAUTE_TEMPERATURE,
        justification: 'Point de comparaison indéterminé.',
        warnings,
      };
  }
}

/**
 * Vérifie la compatibilité entre la température de départ nécessaire et la
 * limite constructeur au froid annoncé.
 */
export function verifierDepartAuFroid(
  flowTempC: number | null,
  baseTempDeciC: number | null,
): EngineWarning[] {
  if (flowTempC === null || baseTempDeciC === null) return [];
  if (baseTempDeciC > SEUIL_GRAND_FROID_DECI_C) return [];
  if (flowTempC <= DEPART_MAX_GRAND_FROID_C) return [];

  return [
    warning(
      'DEPART_GRAND_FROID',
      'BLOQUANT',
      `Température extérieure de référence de ${(baseTempDeciC / 10).toFixed(1).replace('.', ',')} °C et départ nécessaire de ${flowTempC} °C : le constructeur annonce ${DEPART_MAX_GRAND_FROID_C} °C de départ jusqu'à -10 °C extérieur. VALIDATION TECHNIQUE REQUISE.`,
    ),
  ];
}

/**
 * Références sélectionnables selon l'alimentation du logement.
 *
 * Monophasé : uniquement les modèles O-S (règle explicite).
 * Triphasé : les modèles O-T deviennent disponibles ; les O-S restent
 * proposables, faute de quoi un besoin de 6 kW imposerait un groupe de 10 kW,
 * la gamme triphasée ne descendant pas plus bas.
 */
export function alimentationCompatible(
  alimentationLogement: 'MONOPHASE' | 'TRIPHASE',
  alimentationProduit: 'MONOPHASE' | 'TRIPHASE' | null,
): boolean {
  if (alimentationProduit === null) return false;
  if (alimentationLogement === 'MONOPHASE') return alimentationProduit === 'MONOPHASE';
  return true;
}
