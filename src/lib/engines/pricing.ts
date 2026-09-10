/**
 * MOTEUR DE PRICING — construit le prix de vente réel d'un projet à partir des
 * règles tarifaires administrables (cahier des charges V1, §7).
 *
 * Le moteur ne connaît aucun prix « en dur » : il reçoit les règles actives et
 * les applique. Si aucune règle ne couvre la configuration demandée, il ne
 * calcule rien et signale « PARAMÉTRAGE / VALIDATION REQUIS ».
 */

import { addCents, multiplyCents, type Cents } from '@/lib/money';
import {
  WARNING_VALIDATION_ADMINISTRATIVE,
  hasBlocking,
  warning,
  type EngineWarning,
  type PowerSupply,
  type PriceRuleSnapshot,
  type SystemType,
} from './types';

/** Codes des règles tarifaires attendus par la V1. */
export const PRICE_CODES = {
  AIR_EAU_BASE: 'AIR_EAU_BASE',
  AIR_EAU_OPT_BI_ZONE: 'AIR_EAU_OPT_BI_ZONE',
  AIR_EAU_OPT_TRIPHASE: 'AIR_EAU_OPT_TRIPHASE',
  AIR_EAU_OPT_BALLON_THERMO: 'AIR_EAU_OPT_BALLON_THERMO',
  AIR_AIR_1_SPLIT_35: 'AIR_AIR_1_SPLIT_35',
  AIR_AIR_1_SPLIT_50: 'AIR_AIR_1_SPLIT_50',
  AIR_AIR_2_SPLITS: 'AIR_AIR_2_SPLITS',
  AIR_AIR_3_SPLITS: 'AIR_AIR_3_SPLITS',
  AIR_AIR_4_SPLITS: 'AIR_AIR_4_SPLITS',
  AIR_AIR_5_SPLITS: 'AIR_AIR_5_SPLITS',
  AIR_AIR_OPT_POMPE_RELEVAGE: 'AIR_AIR_OPT_POMPE_RELEVAGE',
  SERVICE_ENTRETIEN_ANNUEL: 'SERVICE_ENTRETIEN_ANNUEL',
} as const;

export interface PricingInput {
  systemType: SystemType;
  /** Surface chauffée par la PAC, en m² (contrôle de la borne « jusqu'à 200 m² »). */
  heatedAreaM2: number | null;
  /** Alimentation du logement — pilote la proposition automatique de l'option triphasé. */
  powerSupply: PowerSupply | null;
  /** Air/Air : nombre de splits (1 à 5 en V1). */
  splitCount?: number | null;
  /**
   * Air/Air mono-split : code de la règle tarifaire retenue
   * (`AIR_AIR_1_SPLIT_35` ou `AIR_AIR_1_SPLIT_50`).
   */
  monoSplitPriceCode?: string | null;
  /** Codes des options cochées par le commercial. */
  selectedOptionCodes: readonly string[];
  /** Règles tarifaires actives à la date de référence. */
  priceRules: readonly PriceRuleSnapshot[];
}

export interface PricingLine {
  code: string;
  label: string;
  kind: 'BASE' | 'OPTION' | 'SERVICE';
  quantity: number;
  unitPriceCents: Cents;
  totalCents: Cents;
  ruleId: string;
  ruleVersion: number;
  /** true = ligne affichée mais exclue du total projet (ex. entretien annuel). */
  excludedFromProjectTotal: boolean;
}

export interface PricingResult {
  /** Prix de vente réel TTC = base + options incluses au projet. */
  salePriceCents: Cents;
  baseLine: PricingLine | null;
  optionLines: PricingLine[];
  /** Lignes affichées sur le devis mais hors total projet (services annuels). */
  excludedLines: PricingLine[];
  warnings: EngineWarning[];
  /** Options disponibles pour la configuration, pour affichage des cases à cocher. */
  availableOptions: Array<{
    code: string;
    label: string;
    amountCents: Cents;
    description: string | null;
    selected: boolean;
    /** Proposée automatiquement par le moteur (ex. triphasé si logement triphasé). */
    autoSuggested: boolean;
    excludedFromProjectTotal: boolean;
  }>;
  blocking: boolean;
}

function toLine(rule: PriceRuleSnapshot, quantity = 1): PricingLine {
  return {
    code: rule.code,
    label: rule.label,
    kind: rule.kind,
    quantity,
    unitPriceCents: rule.amountCents,
    totalCents: multiplyCents(rule.amountCents, quantity),
    ruleId: rule.id,
    ruleVersion: rule.version,
    excludedFromProjectTotal: rule.conditions?.excludedFromProjectTotal === true,
  };
}

/** Détermine le code de la règle de base à appliquer selon la configuration. */
export function resolveBasePriceCode(input: PricingInput): string | null {
  if (input.systemType === 'AIR_EAU') return PRICE_CODES.AIR_EAU_BASE;

  const count = input.splitCount ?? 0;
  if (count === 1) {
    // Deux tarifs existent pour le mono-split (3,5 kW et 5 kW) : le choix est
    // porté par la sélection produit, jamais deviné par le moteur.
    return input.monoSplitPriceCode ?? null;
  }
  switch (count) {
    case 2:
      return PRICE_CODES.AIR_AIR_2_SPLITS;
    case 3:
      return PRICE_CODES.AIR_AIR_3_SPLITS;
    case 4:
      return PRICE_CODES.AIR_AIR_4_SPLITS;
    case 5:
      return PRICE_CODES.AIR_AIR_5_SPLITS;
    default:
      return null;
  }
}

export function calculatePricing(input: PricingInput): PricingResult {
  const warnings: EngineWarning[] = [];
  const rules = input.priceRules.filter(
    (rule) => rule.systemType === null || rule.systemType === input.systemType,
  );
  const byCode = new Map(rules.map((rule) => [rule.code, rule] as const));

  // ------------------------------- Prix de base ----------------------------
  let baseLine: PricingLine | null = null;
  const baseCode = resolveBasePriceCode(input);

  if (!baseCode) {
    if (input.systemType === 'AIR_AIR' && (input.splitCount ?? 0) === 1) {
      warnings.push(
        warning(
          'AIR_AIR_MONOSPLIT_TARIF_NON_CHOISI',
          'BLOQUANT',
          "Mono-split : sélectionnez la puissance tarifée (3,5 kW ou 5 kW). Les autres puissances du catalogue ne sont pas tarifées en V1 et ne peuvent pas être chiffrées automatiquement.",
        ),
      );
    } else {
      warnings.push(
        warning(
          'CONFIGURATION_NON_TARIFEE',
          'BLOQUANT',
          `Aucun tarif V1 ne couvre une configuration à ${input.splitCount ?? 0} split(s). ${WARNING_VALIDATION_ADMINISTRATIVE}.`,
        ),
      );
    }
  } else {
    const baseRule = byCode.get(baseCode);
    if (!baseRule) {
      warnings.push(
        warning(
          'TARIF_BASE_ABSENT',
          'BLOQUANT',
          `Aucun tarif actif « ${baseCode} » n'est paramétré. PARAMÉTRAGE / VALIDATION REQUIS.`,
        ),
      );
    } else {
      const maxArea = baseRule.conditions?.maxHeatedAreaM2;
      if (maxArea !== undefined && input.heatedAreaM2 !== null && input.heatedAreaM2 > maxArea) {
        warnings.push(
          warning(
            'SURFACE_HORS_TARIF',
            'BLOQUANT',
            `Le tarif « ${baseRule.label} » couvre les logements jusqu'à ${maxArea} m². Surface chauffée déclarée : ${input.heatedAreaM2} m². ${WARNING_VALIDATION_ADMINISTRATIVE} — établissez un chiffrage sur mesure.`,
          ),
        );
      } else {
        baseLine = toLine(baseRule);
        if (maxArea !== undefined && input.heatedAreaM2 === null) {
          warnings.push(
            warning(
              'SURFACE_NON_RENSEIGNEE',
              'ATTENTION',
              `Surface chauffée non renseignée : le tarif « ${baseRule.label} » n'est valable que jusqu'à ${maxArea} m².`,
            ),
          );
        }
      }
    }
  }

  // -------------------------------- Options --------------------------------
  const optionRules = rules.filter((rule) => rule.kind === 'OPTION' || rule.kind === 'SERVICE');
  const selected = new Set(input.selectedOptionCodes);

  const availableOptions = optionRules.map((rule) => {
    const autoSuggested =
      rule.conditions?.requiresPowerSupply !== undefined &&
      rule.conditions.requiresPowerSupply === input.powerSupply;
    return {
      code: rule.code,
      label: rule.label,
      amountCents: rule.amountCents,
      description: rule.description ?? null,
      selected: selected.has(rule.code),
      autoSuggested,
      excludedFromProjectTotal: rule.conditions?.excludedFromProjectTotal === true,
    };
  });

  const optionLines: PricingLine[] = [];
  const excludedLines: PricingLine[] = [];

  for (const code of input.selectedOptionCodes) {
    const rule = byCode.get(code);
    if (!rule) {
      warnings.push(
        warning(
          'OPTION_INCONNUE',
          'BLOQUANT',
          `L'option « ${code} » n'existe pas ou n'est plus active dans le catalogue tarifaire. PARAMÉTRAGE / VALIDATION REQUIS.`,
        ),
      );
      continue;
    }
    if (rule.kind === 'BASE') {
      warnings.push(
        warning(
          'OPTION_INVALIDE',
          'BLOQUANT',
          `« ${rule.label} » est un tarif de base et ne peut pas être coché comme option.`,
        ),
      );
      continue;
    }
    const line = toLine(rule);
    if (line.excludedFromProjectTotal) excludedLines.push(line);
    else optionLines.push(line);

    // Cohérence mono/tri : l'option triphasé n'a de sens que sur un logement triphasé.
    const requires = rule.conditions?.requiresPowerSupply;
    if (requires && input.powerSupply && requires !== input.powerSupply) {
      warnings.push(
        warning(
          'OPTION_ALIMENTATION_INCOHERENTE',
          'BLOQUANT',
          `L'option « ${rule.label} » suppose une alimentation ${requires === 'TRIPHASE' ? 'triphasée' : 'monophasée'}, or le logement est déclaré ${input.powerSupply === 'TRIPHASE' ? 'triphasé' : 'monophasé'}.`,
        ),
      );
    }
    if (requires && !input.powerSupply) {
      warnings.push(
        warning(
          'ALIMENTATION_NON_RENSEIGNEE',
          'BLOQUANT',
          `Renseignez l'alimentation électrique du logement (monophasé / triphasé) avant d'appliquer l'option « ${rule.label} ».`,
        ),
      );
    }
  }

  // Rappel automatique : logement triphasé et option triphasé non cochée.
  const triRule = byCode.get(PRICE_CODES.AIR_EAU_OPT_TRIPHASE);
  if (
    input.systemType === 'AIR_EAU' &&
    input.powerSupply === 'TRIPHASE' &&
    triRule &&
    !selected.has(PRICE_CODES.AIR_EAU_OPT_TRIPHASE)
  ) {
    warnings.push(
      warning(
        'OPTION_TRIPHASE_SUGGEREE',
        'ATTENTION',
        `Le logement est déclaré triphasé : l'option « ${triRule.label} » est-elle à appliquer ?`,
      ),
    );
  }

  const salePriceCents = addCents(
    baseLine?.totalCents ?? 0,
    ...optionLines.map((line) => line.totalCents),
  );

  return {
    salePriceCents,
    baseLine,
    optionLines,
    excludedLines,
    warnings,
    availableOptions,
    blocking: hasBlocking(warnings) || baseLine === null,
  };
}
