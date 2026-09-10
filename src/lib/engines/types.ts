/**
 * Types partagés par tous les moteurs métier déterministes.
 *
 * Les moteurs sont des FONCTIONS PURES : ils ne connaissent ni la base de
 * données, ni React, ni le réseau. Ils reçoivent en entrée un « snapshot » de
 * barème (prix, aides, coefficients) et rendent un résultat reproductible.
 * C'est ce qui permet de tester les règles critiques et de figer un devis :
 * un devis émis rejoue exactement le même calcul, même si l'administrateur
 * modifie les barèmes le lendemain.
 */

import type { Cents } from '@/lib/money';

export type SystemType = 'AIR_EAU' | 'AIR_AIR';
export type IncomeProfile = 'BLEU' | 'JAUNE' | 'VIOLET' | 'ROSE';
export type PowerSupply = 'MONOPHASE' | 'TRIPHASE';
export type InsulationLevel =
  | 'TRES_BONNE'
  | 'BONNE'
  | 'MOYENNE'
  | 'FAIBLE'
  | 'TRES_FAIBLE'
  | 'INCONNU';

/** Niveau de gravité d'une alerte produite par un moteur. */
export type WarningLevel =
  /** Information à afficher, n'empêche rien. */
  | 'INFO'
  /** Point à confirmer : le résultat reste utilisable mais doit être signalé. */
  | 'ATTENTION'
  /** Empêche la signature / l'engagement : donnée manquante ou hors règles. */
  | 'BLOQUANT';

export interface EngineWarning {
  code: string;
  level: WarningLevel;
  /** Message affichable tel quel au commercial, en français, sans jargon. */
  message: string;
}

export const WARNING_PARAMETRAGE_REQUIS = 'PARAMÉTRAGE / VALIDATION REQUIS';
export const WARNING_VALIDATION_TECHNIQUE = 'VALIDATION TECHNIQUE REQUISE';
export const WARNING_VALIDATION_CONTRACTUELLE = 'VALIDATION CONTRACTUELLE REQUISE';
export const WARNING_VALIDATION_ADMINISTRATIVE = 'VALIDATION ADMINISTRATIVE REQUISE';

export function warning(code: string, level: WarningLevel, message: string): EngineWarning {
  return { code, level, message };
}

export function hasBlocking(warnings: readonly EngineWarning[]): boolean {
  return warnings.some((w) => w.level === 'BLOQUANT');
}

/** Une ligne d'un barème de plafonds de ressources. */
export interface IncomeThresholdRow {
  /** Nombre de personnes ; null pour la ligne « par personne supplémentaire ». */
  peopleCount: number | null;
  isIncrement: boolean;
  ileDeFrance: boolean;
  bleuMaxCents: Cents;
  jauneMaxCents: Cents;
  violetMaxCents: Cents;
}

/** Un montant d'aide, éventuellement conditionné par la surface chauffée. */
export interface AidAmountRow {
  profile: IncomeProfile;
  amountCents: Cents;
  /** Bornes de surface de plein barème, incluses. */
  minAreaM2: number | null;
  maxAreaM2: number | null;
  /** Décote appliquée sous `reductionBelowAreaM2`. */
  reductionBelowAreaM2: number | null;
  reductionBelowAreaCents: Cents | null;
  note?: string | null;
}

export interface AidSchemeSnapshot {
  id: string;
  type: 'MPR' | 'CEE';
  code: string;
  label: string;
  operator?: string | null;
  campaign?: string | null;
  systemType?: SystemType | null;
  sourceReference?: string | null;
  version: number;
  validFrom: string;
  validUntil?: string | null;
  amounts: AidAmountRow[];
  thresholds?: IncomeThresholdRow[];
  notes?: string | null;
}

export interface PriceRuleSnapshot {
  id: string;
  code: string;
  label: string;
  kind: 'BASE' | 'OPTION' | 'SERVICE';
  systemType: SystemType | null;
  amountCents: Cents;
  vatRateBps: number | null;
  conditions: PriceRuleConditions | null;
  description?: string | null;
  version: number;
  validFrom: string;
  validUntil?: string | null;
}

/** Conditions d'application structurées d'une règle tarifaire. */
export interface PriceRuleConditions {
  /** Surface chauffée maximale couverte par ce prix, en m². */
  maxHeatedAreaM2?: number;
  /** Nombre de splits exact couvert par ce prix (Air/Air). */
  splitCount?: number;
  /** Code article du produit associé (mapping tarif <-> référence catalogue). */
  articleCode?: string;
  /** Alimentation requise pour proposer automatiquement cette option. */
  requiresPowerSupply?: PowerSupply;
  /** Le montant est-il inclus dans le reste à charge du projet ? */
  excludedFromProjectTotal?: boolean;
}

export interface DiscountSnapshot {
  id: string;
  code: string;
  /** Libellé imposé, affiché tel quel sur le devis. */
  label: string;
  amountCents: Cents;
  validityDays: number;
  systemType: SystemType | null;
  version: number;
  validFrom: string;
  validUntil?: string | null;
}
