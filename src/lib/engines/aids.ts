/**
 * MOTEUR D'AIDES — classification du foyer et calcul MaPrimeRénov' / CEE.
 *
 * Sources des règles implémentées (cahier des charges V1, §6) :
 *  - Plafonds de ressources : ANAH, MaPrimeRénov' Mode d'emploi 2026 [VÉRIFIÉ]
 *  - Forfaits MPR PAC Air/Eau : ANAH, Guide des aides financières 2026 [VÉRIFIÉ]
 *  - Barème CEE Air/Eau + décote < 90 m² : RÈGLE MÉTIER, à adosser à une
 *    campagne/opérateur avant production (cf. ALERTE 3 du cahier des charges).
 *
 * Le moteur n'invente jamais un montant : si aucun barème actif ne couvre la
 * situation, il renvoie 0 € et une alerte explicite.
 */

import { addCents, clampToZero, subtractCents, type Cents } from '@/lib/money';
import {
  WARNING_VALIDATION_ADMINISTRATIVE,
  hasBlocking,
  warning,
  type AidSchemeSnapshot,
  type EngineWarning,
  type IncomeProfile,
  type IncomeThresholdRow,
  type SystemType,
} from './types';

export interface HouseholdInput {
  /** Nombre de personnes composant le ménage (>= 1). */
  peopleCount: number;
  /** Revenu fiscal de référence total, en centimes. */
  taxableIncomeCents: Cents;
  /** true = Île-de-France, false = hors Île-de-France. */
  ileDeFrance: boolean;
}

export interface ProfileResult {
  profile: IncomeProfile;
  /** Plafonds effectivement appliqués (majorations incluses). */
  appliedThresholds: {
    bleuMaxCents: Cents;
    jauneMaxCents: Cents;
    violetMaxCents: Cents;
    /** Nombre de personnes supplémentaires ayant donné lieu à majoration. */
    extraPeople: number;
  };
  warnings: EngineWarning[];
}

/**
 * Détermine le profil de ressources BLEU / JAUNE / VIOLET / ROSE.
 *
 * Règle : le barème donne les plafonds pour 1 à 5 personnes. Au-delà de 5, on
 * ajoute la majoration « par personne supplémentaire » autant de fois que
 * nécessaire. ROSE = RFR strictement supérieur au plafond VIOLET.
 */
export function classifyIncomeProfile(
  household: HouseholdInput,
  thresholds: readonly IncomeThresholdRow[],
): ProfileResult {
  const warnings: EngineWarning[] = [];

  if (!Number.isInteger(household.peopleCount) || household.peopleCount < 1) {
    return {
      profile: 'ROSE',
      appliedThresholds: { bleuMaxCents: 0, jauneMaxCents: 0, violetMaxCents: 0, extraPeople: 0 },
      warnings: [
        warning(
          'FOYER_NB_PERSONNES_INVALIDE',
          'BLOQUANT',
          "Le nombre de personnes composant le ménage doit être renseigné (au moins 1).",
        ),
      ],
    };
  }

  const zoneRows = thresholds.filter((row) => row.ileDeFrance === household.ileDeFrance);
  const baseRows = zoneRows.filter((row) => !row.isIncrement && row.peopleCount !== null);
  const incrementRow = zoneRows.find((row) => row.isIncrement);

  if (baseRows.length === 0) {
    return {
      profile: 'ROSE',
      appliedThresholds: { bleuMaxCents: 0, jauneMaxCents: 0, violetMaxCents: 0, extraPeople: 0 },
      warnings: [
        warning(
          'BAREME_PLAFONDS_ABSENT',
          'BLOQUANT',
          `Aucun barème de plafonds de ressources actif pour la zone ${
            household.ileDeFrance ? 'Île-de-France' : 'hors Île-de-France'
          }. PARAMÉTRAGE / VALIDATION REQUIS.`,
        ),
      ],
    };
  }

  const maxDefinedPeople = Math.max(...baseRows.map((row) => row.peopleCount as number));
  const cappedPeople = Math.min(household.peopleCount, maxDefinedPeople);
  const extraPeople = Math.max(0, household.peopleCount - maxDefinedPeople);

  const baseRow = baseRows.find((row) => row.peopleCount === cappedPeople);
  if (!baseRow) {
    return {
      profile: 'ROSE',
      appliedThresholds: { bleuMaxCents: 0, jauneMaxCents: 0, violetMaxCents: 0, extraPeople: 0 },
      warnings: [
        warning(
          'BAREME_PLAFONDS_INCOMPLET',
          'BLOQUANT',
          `Le barème de plafonds ne couvre pas ${cappedPeople} personne(s). PARAMÉTRAGE / VALIDATION REQUIS.`,
        ),
      ],
    };
  }

  if (extraPeople > 0 && !incrementRow) {
    warnings.push(
      warning(
        'BAREME_MAJORATION_ABSENTE',
        'BLOQUANT',
        `Le ménage compte ${household.peopleCount} personnes mais aucune majoration « par personne supplémentaire » n'est paramétrée. PARAMÉTRAGE / VALIDATION REQUIS.`,
      ),
    );
  }

  const bump = (base: Cents, increment: Cents | undefined): Cents =>
    extraPeople > 0 && increment !== undefined ? base + increment * extraPeople : base;

  const bleuMaxCents = bump(baseRow.bleuMaxCents, incrementRow?.bleuMaxCents);
  const jauneMaxCents = bump(baseRow.jauneMaxCents, incrementRow?.jauneMaxCents);
  const violetMaxCents = bump(baseRow.violetMaxCents, incrementRow?.violetMaxCents);

  const rfr = household.taxableIncomeCents;
  let profile: IncomeProfile;
  if (rfr <= bleuMaxCents) profile = 'BLEU';
  else if (rfr <= jauneMaxCents) profile = 'JAUNE';
  else if (rfr <= violetMaxCents) profile = 'VIOLET';
  else profile = 'ROSE';

  return {
    profile,
    appliedThresholds: { bleuMaxCents, jauneMaxCents, violetMaxCents, extraPeople },
    warnings,
  };
}

export interface AidCalculationInput {
  household: HouseholdInput;
  systemType: SystemType;
  /** Surface chauffée par la PAC, en m². Indispensable au barème CEE. */
  heatedAreaM2: number | null;
  /** Le projet comporte-t-il un ballon thermodynamique ? */
  includesThermodynamicTank?: boolean;
  incomeThresholdScheme: AidSchemeSnapshot | null;
  mprScheme: AidSchemeSnapshot | null;
  ceeScheme: AidSchemeSnapshot | null;
}

export interface AidLine {
  type: 'MPR' | 'CEE';
  label: string;
  amountCents: Cents;
  schemeId: string | null;
  schemeLabel: string | null;
  detail?: string;
}

export interface AidCalculationResult {
  profile: IncomeProfile;
  appliedThresholds: ProfileResult['appliedThresholds'];
  mprAmountCents: Cents;
  ceeAmountCents: Cents;
  totalAidsCents: Cents;
  lines: AidLine[];
  warnings: EngineWarning[];
  /** Snapshot des barèmes utilisés — recopié tel quel dans le devis. */
  schemeSnapshot: {
    incomeThresholds: AidSchemeSnapshot | null;
    mpr: AidSchemeSnapshot | null;
    cee: AidSchemeSnapshot | null;
    computedAt: string;
  };
  /** true si un élément empêche d'engager l'entreprise sur ces montants. */
  blocking: boolean;
}

/**
 * Sélectionne le montant applicable dans un barème, pour un profil donné et
 * une surface chauffée donnée. Applique la décote de surface si prévue.
 */
function resolveAmount(
  scheme: AidSchemeSnapshot,
  profile: IncomeProfile,
  heatedAreaM2: number | null,
): { amountCents: Cents; detail: string; warnings: EngineWarning[] } {
  const warnings: EngineWarning[] = [];
  const rows = scheme.amounts.filter((row) => row.profile === profile);

  if (rows.length === 0) {
    return {
      amountCents: 0,
      detail: `Aucun montant paramétré pour le profil ${profile}.`,
      warnings: [
        warning(
          `${scheme.type}_PROFIL_NON_COUVERT`,
          'ATTENTION',
          `Le barème « ${scheme.label} » ne prévoit aucun montant pour le profil ${profile}.`,
        ),
      ],
    };
  }

  // Ligne sans condition de surface : applicable directement (cas MaPrimeRénov').
  const unconditional = rows.find((row) => row.minAreaM2 === null && row.maxAreaM2 === null);

  const areaScoped = rows.filter((row) => row.minAreaM2 !== null || row.maxAreaM2 !== null);
  if (areaScoped.length > 0) {
    if (heatedAreaM2 === null) {
      return {
        amountCents: 0,
        detail: 'Surface chauffée non renseignée.',
        warnings: [
          warning(
            `${scheme.type}_SURFACE_MANQUANTE`,
            'BLOQUANT',
            `Le barème « ${scheme.label} » dépend de la surface chauffée. Renseignez la surface chauffée par la PAC pour obtenir le montant.`,
          ),
        ],
      };
    }

    const inRange = areaScoped.find(
      (row) =>
        (row.minAreaM2 === null || heatedAreaM2 >= row.minAreaM2) &&
        (row.maxAreaM2 === null || heatedAreaM2 <= row.maxAreaM2),
    );

    if (inRange) {
      return {
        amountCents: inRange.amountCents,
        detail: `Barème plein — surface chauffée ${heatedAreaM2} m².`,
        warnings,
      };
    }

    // Hors plage : soit sous la borne basse (décote possible), soit au-dessus.
    const lowest = areaScoped.reduce((acc, row) =>
      (row.minAreaM2 ?? 0) < (acc.minAreaM2 ?? 0) ? row : acc,
    );
    const highestMax = areaScoped.reduce<number | null>((acc, row) => {
      if (row.maxAreaM2 === null) return null;
      return acc === null ? acc : Math.max(acc, row.maxAreaM2);
    }, 0);

    if (
      lowest.reductionBelowAreaM2 !== null &&
      lowest.reductionBelowAreaCents !== null &&
      heatedAreaM2 < lowest.reductionBelowAreaM2
    ) {
      const reduced = clampToZero(subtractCents(lowest.amountCents, lowest.reductionBelowAreaCents));
      return {
        amountCents: reduced,
        detail: `Surface chauffée ${heatedAreaM2} m² (< ${lowest.reductionBelowAreaM2} m²) — décote appliquée.`,
        warnings,
      };
    }

    if (highestMax !== null && heatedAreaM2 > highestMax) {
      return {
        amountCents: 0,
        detail: `Surface chauffée ${heatedAreaM2} m² supérieure à ${highestMax} m².`,
        warnings: [
          warning(
            `${scheme.type}_SURFACE_HORS_BAREME`,
            'BLOQUANT',
            `Surface chauffée de ${heatedAreaM2} m² : aucune règle n'est définie au-delà de ${highestMax} m². ${WARNING_VALIDATION_ADMINISTRATIVE} — le montant n'est pas calculé automatiquement.`,
          ),
        ],
      };
    }
  }

  if (unconditional) {
    return { amountCents: unconditional.amountCents, detail: 'Forfait applicable au profil.', warnings };
  }

  return {
    amountCents: 0,
    detail: 'Aucune règle applicable.',
    warnings: [
      warning(
        `${scheme.type}_AUCUNE_REGLE`,
        'BLOQUANT',
        `Aucune règle du barème « ${scheme.label} » ne couvre cette situation. ${WARNING_VALIDATION_ADMINISTRATIVE}.`,
      ),
    ],
  };
}

/**
 * Calcule les aides publiques estimées pour un projet.
 *
 * Note métier V1 (cahier des charges §6.4) : aucune aide n'est intégrée au
 * ballon thermodynamique dans ce calcul commercial. Le CRM ne doit PAS
 * affirmer qu'aucune aide publique n'existe pour un ballon thermodynamique.
 */
export function calculateAids(input: AidCalculationInput): AidCalculationResult {
  const warnings: EngineWarning[] = [];
  const lines: AidLine[] = [];

  const thresholds = input.incomeThresholdScheme?.thresholds ?? [];
  const profileResult = classifyIncomeProfile(input.household, thresholds);
  warnings.push(...profileResult.warnings);

  let mprAmountCents: Cents = 0;
  let ceeAmountCents: Cents = 0;

  // ---------------------------- MaPrimeRénov' -----------------------------
  if (input.mprScheme) {
    const resolved = resolveAmount(input.mprScheme, profileResult.profile, input.heatedAreaM2);
    mprAmountCents = resolved.amountCents;
    warnings.push(...resolved.warnings);
    lines.push({
      type: 'MPR',
      label: "MaPrimeRénov'",
      amountCents: mprAmountCents,
      schemeId: input.mprScheme.id,
      schemeLabel: input.mprScheme.label,
      detail: resolved.detail,
    });
    if (profileResult.profile === 'ROSE' && mprAmountCents === 0) {
      warnings.push(
        warning(
          'MPR_PROFIL_ROSE',
          'INFO',
          "Profil ROSE (revenus supérieurs) : pas de MaPrimeRénov' sur ce forfait selon le barème en vigueur.",
        ),
      );
    }
  } else {
    warnings.push(
      warning(
        'MPR_BAREME_ABSENT',
        'BLOQUANT',
        `Aucun barème MaPrimeRénov' actif pour une installation ${
          input.systemType === 'AIR_EAU' ? 'Air/Eau' : 'Air/Air'
        }. PARAMÉTRAGE / VALIDATION REQUIS — le montant n'est pas calculé.`,
      ),
    );
  }

  // -------------------------------- CEE -----------------------------------
  if (input.ceeScheme) {
    const resolved = resolveAmount(input.ceeScheme, profileResult.profile, input.heatedAreaM2);
    ceeAmountCents = resolved.amountCents;
    warnings.push(...resolved.warnings);
    lines.push({
      type: 'CEE',
      label: 'Prime CEE',
      amountCents: ceeAmountCents,
      schemeId: input.ceeScheme.id,
      schemeLabel: input.ceeScheme.label,
      detail: resolved.detail,
    });
    if (!input.ceeScheme.operator) {
      warnings.push(
        warning(
          'CEE_OPERATEUR_NON_RENSEIGNE',
          'ATTENTION',
          "Le barème CEE utilisé n'identifie pas d'opérateur/délégataire ni de campagne. Le montant en euros d'une prime CEE dépend du contrat : à confirmer avant tout engagement.",
        ),
      );
    }
  } else {
    warnings.push(
      warning(
        'CEE_BAREME_ABSENT',
        'BLOQUANT',
        `Aucun barème CEE actif pour une installation ${
          input.systemType === 'AIR_EAU' ? 'Air/Eau' : 'Air/Air'
        }. PARAMÉTRAGE / VALIDATION REQUIS — aucune prime CEE n'est annoncée.`,
      ),
    );
  }

  // ------------------------- Ballon thermodynamique ------------------------
  if (input.includesThermodynamicTank) {
    warnings.push(
      warning(
        'BALLON_THERMO_SANS_AIDE',
        'INFO',
        "Aucune aide ballon thermodynamique n'est intégrée à cette offre / à ce calcul. Le supplément reste dans le reste à charge.",
      ),
    );
  }

  const totalAidsCents = addCents(mprAmountCents, ceeAmountCents);

  return {
    profile: profileResult.profile,
    appliedThresholds: profileResult.appliedThresholds,
    mprAmountCents,
    ceeAmountCents,
    totalAidsCents,
    lines,
    warnings,
    schemeSnapshot: {
      incomeThresholds: input.incomeThresholdScheme,
      mpr: input.mprScheme,
      cee: input.ceeScheme,
      computedAt: new Date().toISOString(),
    },
    blocking: hasBlocking(warnings),
  };
}

/** Libellés et couleurs d'affichage des profils (usage UI et PDF). */
export const PROFILE_META: Record<
  IncomeProfile,
  { label: string; shortLabel: string; hex: string; textHex: string }
> = {
  BLEU: { label: 'Ménage très modeste', shortLabel: 'Bleu', hex: '#1D4ED8', textHex: '#FFFFFF' },
  JAUNE: { label: 'Ménage modeste', shortLabel: 'Jaune', hex: '#CA8A04', textHex: '#FFFFFF' },
  VIOLET: { label: 'Ménage intermédiaire', shortLabel: 'Violet', hex: '#7E22CE', textHex: '#FFFFFF' },
  ROSE: { label: 'Ménage aux revenus supérieurs', shortLabel: 'Rose', hex: '#DB2777', textHex: '#FFFFFF' },
};

/** Mention obligatoire à afficher partout où des aides sont estimées. */
export const AIDS_DISCLAIMER =
  "Aides estimatives sous réserve d'éligibilité, de validation des dossiers et des barèmes en vigueur.";
