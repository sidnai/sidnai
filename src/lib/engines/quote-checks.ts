/**
 * CONTRÔLES DE COHÉRENCE AVANT SIGNATURE (cahier des charges du projet, §29).
 *
 * Ces contrôles s'exécutent automatiquement avant de permettre la signature.
 * Un contrôle en échec BLOQUANT empêche la signature et explique précisément
 * pourquoi. Aucun contrôle ne « corrige » silencieusement une valeur.
 */

import { addCents, subtractCents, type Cents } from '@/lib/money';
import { isQuoteExpired } from './financial';
import type { EngineWarning, SystemType } from './types';

export type CheckStatus = 'OK' | 'ATTENTION' | 'BLOQUANT';

export interface CheckResult {
  code: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface QuoteCheckInput {
  systemType: SystemType | null;
  customer: {
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
  } | null;
  siteAddress: {
    addressLine1: string | null;
    postalCode: string | null;
    city: string | null;
  } | null;
  /** Références produit figées sur le devis. */
  productReferences: readonly { reference: string | null; label: string; existsInCatalog: boolean }[];
  powerSupply: 'MONOPHASE' | 'TRIPHASE' | null;
  /** Alimentation exigée par les références retenues. */
  requiredPowerSupply: 'MONOPHASE' | 'TRIPHASE' | null;
  pricing: { salePriceCents: Cents; hasBase: boolean; blocking: boolean };
  aids: {
    computed: boolean;
    mprSchemeActive: boolean;
    ceeSchemeActive: boolean;
    mprAmountCents: Cents;
    ceeAmountCents: Cents;
    blocking: boolean;
  };
  financial: {
    catalogPriceCents: Cents;
    discountAmountCents: Cents;
    priceAfterDiscountCents: Cents;
    remainingCostCents: Cents;
    quoteExpiresAt: Date;
    discountExpiresAt: Date | null;
  };
  sizing: {
    performed: boolean;
    status: 'CONFORME' | 'VALIDATION_TECHNIQUE_REQUISE' | 'PARAMETRAGE_REQUIS' | null;
  };
  /** Alertes remontées par les autres moteurs, agrégées. */
  engineWarnings: readonly EngineWarning[];
  paymentMethod: 'VIREMENT' | 'CHEQUE' | 'ESPECES' | null;
  /** Plafond légal/métier pour un règlement en espèces, en centimes. */
  cashPaymentLimitCents: Cents;
  /** Textes contractuels non encore validés juridiquement. */
  unvalidatedTexts: readonly string[];
  referenceDate?: Date;
}

export interface QuoteCheckReport {
  checks: CheckResult[];
  /** true = la signature est autorisée. */
  canSign: boolean;
  blockingCount: number;
  warningCount: number;
}

function check(code: string, label: string, status: CheckStatus, detail: string): CheckResult {
  return { code, label, status, detail };
}

export function runQuoteChecks(input: QuoteCheckInput): QuoteCheckReport {
  const now = input.referenceDate ?? new Date();
  const checks: CheckResult[] = [];

  // ----------------------------- Client identifié --------------------------
  const customerOk = Boolean(
    input.customer?.firstName?.trim() && input.customer?.lastName?.trim() && input.customer?.phone?.trim(),
  );
  checks.push(
    check(
      'CLIENT_IDENTIFIE',
      'Client identifié',
      customerOk ? 'OK' : 'BLOQUANT',
      customerOk
        ? `${input.customer?.firstName} ${input.customer?.lastName}`
        : 'Nom, prénom et téléphone du client sont obligatoires avant signature.',
    ),
  );

  // ----------------------------- Adresse chantier --------------------------
  const addressOk = Boolean(
    input.siteAddress?.addressLine1?.trim() &&
      input.siteAddress?.postalCode?.trim() &&
      input.siteAddress?.city?.trim(),
  );
  checks.push(
    check(
      'ADRESSE_CHANTIER',
      'Adresse du chantier renseignée',
      addressOk ? 'OK' : 'BLOQUANT',
      addressOk
        ? `${input.siteAddress?.addressLine1}, ${input.siteAddress?.postalCode} ${input.siteAddress?.city}`
        : "L'adresse complète du chantier est obligatoire.",
    ),
  );

  // ------------------------------ Matériel ---------------------------------
  const hasProducts = input.productReferences.length > 0;
  checks.push(
    check(
      'MATERIEL_SELECTIONNE',
      'Matériel sélectionné',
      hasProducts ? 'OK' : 'BLOQUANT',
      hasProducts
        ? `${input.productReferences.length} référence(s) au devis.`
        : 'Aucun matériel sélectionné : le devis ne peut pas être signé.',
    ),
  );

  const missingRefs = input.productReferences.filter((p) => !p.reference?.trim() || !p.existsInCatalog);
  checks.push(
    check(
      'REFERENCE_EXISTANTE',
      'Références présentes au catalogue',
      missingRefs.length === 0 ? 'OK' : 'BLOQUANT',
      missingRefs.length === 0
        ? 'Toutes les références proviennent de la base produits.'
        : `Référence(s) absente(s) ou introuvable(s) au catalogue : ${missingRefs.map((p) => p.label).join(', ')}. Une référence ne doit jamais être saisie librement.`,
    ),
  );

  // ------------------------- Alimentation mono/tri -------------------------
  let supplyStatus: CheckStatus = 'OK';
  let supplyDetail = 'Alimentation cohérente avec les références retenues.';
  if (!input.powerSupply) {
    supplyStatus = 'BLOQUANT';
    supplyDetail = "L'alimentation électrique du logement (monophasé / triphasé) n'est pas renseignée.";
  } else if (input.requiredPowerSupply && input.requiredPowerSupply !== input.powerSupply) {
    supplyStatus = 'BLOQUANT';
    supplyDetail = `Le matériel retenu exige une alimentation ${
      input.requiredPowerSupply === 'TRIPHASE' ? 'triphasée' : 'monophasée'
    } alors que le logement est déclaré ${input.powerSupply === 'TRIPHASE' ? 'triphasé' : 'monophasé'}.`;
  }
  checks.push(check('ALIMENTATION_COMPATIBLE', 'Alimentation mono/tri compatible', supplyStatus, supplyDetail));

  // ------------------------------- Pricing ---------------------------------
  const pricingOk = input.pricing.hasBase && !input.pricing.blocking && input.pricing.salePriceCents > 0;
  checks.push(
    check(
      'PRICING_VALIDE',
      'Pricing valide',
      pricingOk ? 'OK' : 'BLOQUANT',
      pricingOk
        ? 'Prix construit à partir des règles tarifaires actives.'
        : "Le prix ne peut pas être établi à partir des règles tarifaires actives (configuration non tarifée ou barème manquant).",
    ),
  );

  // -------------------------------- Aides ----------------------------------
  const aidsSchemesOk = input.aids.mprSchemeActive && input.aids.ceeSchemeActive;
  const aidsStatus: CheckStatus = !input.aids.computed
    ? 'BLOQUANT'
    : input.aids.blocking || !aidsSchemesOk
      ? 'BLOQUANT'
      : 'OK';
  checks.push(
    check(
      'AIDES_BAREME_ACTIF',
      'Aides calculées avec un barème actif',
      aidsStatus,
      aidsStatus === 'OK'
        ? "Barèmes MaPrimeRénov' et CEE actifs à la date d'émission."
        : !input.aids.computed
          ? "Le calcul d'aides n'a pas été effectué."
          : "Un barème d'aides est absent, expiré ou n'a pas pu être appliqué. Aucun montant ne peut être annoncé au client.",
    ),
  );

  // ------------------------- Cohérence arithmétique ------------------------
  const expectedCatalog = addCents(
    subtractCents(input.financial.catalogPriceCents, input.financial.discountAmountCents),
    input.financial.discountAmountCents,
  );
  const expectedAfterDiscount = subtractCents(
    input.financial.catalogPriceCents,
    input.financial.discountAmountCents,
  );
  const expectedRemaining = subtractCents(
    expectedAfterDiscount,
    input.aids.mprAmountCents,
    input.aids.ceeAmountCents,
  );
  const mathOk =
    expectedCatalog === input.financial.catalogPriceCents &&
    expectedAfterDiscount === input.financial.priceAfterDiscountCents &&
    expectedRemaining === input.financial.remainingCostCents &&
    input.financial.remainingCostCents >= 0;

  checks.push(
    check(
      'RESTE_A_CHARGE_COHERENT',
      'Reste à charge mathématiquement correct',
      mathOk ? 'OK' : 'BLOQUANT',
      mathOk
        ? 'Prix catalogue − remise − aides = reste à charge.'
        : `Incohérence détectée : prix après remise attendu ${expectedAfterDiscount / 100} €, reste à charge attendu ${expectedRemaining / 100} €.`,
    ),
  );

  // ------------------------------- Options ---------------------------------
  const optionWarnings = input.engineWarnings.filter(
    (w) => w.level === 'BLOQUANT' && w.code.startsWith('OPTION_'),
  );
  checks.push(
    check(
      'OPTIONS_COHERENTES',
      'Options cohérentes',
      optionWarnings.length === 0 ? 'OK' : 'BLOQUANT',
      optionWarnings.length === 0
        ? 'Les options cochées sont applicables à la configuration.'
        : optionWarnings.map((w) => w.message).join(' '),
    ),
  );

  // ---------------------------- Validité du devis --------------------------
  const expired = isQuoteExpired(input.financial.quoteExpiresAt, now);
  checks.push(
    check(
      'DEVIS_NON_EXPIRE',
      'Devis non expiré',
      expired ? 'BLOQUANT' : 'OK',
      expired
        ? `Le devis a expiré le ${input.financial.quoteExpiresAt.toLocaleDateString('fr-FR')}. Éditez une nouvelle version avant signature.`
        : `Valable jusqu'au ${input.financial.quoteExpiresAt.toLocaleDateString('fr-FR')}.`,
    ),
  );

  if (input.financial.discountExpiresAt) {
    const discountExpired = now.getTime() > input.financial.discountExpiresAt.getTime();
    checks.push(
      check(
        'REMISE_NON_EXPIREE',
        'Remise commerciale encore valable',
        discountExpired ? 'BLOQUANT' : 'OK',
        discountExpired
          ? `La remise commerciale a expiré le ${input.financial.discountExpiresAt.toLocaleDateString('fr-FR')} : le montant affiché n'est plus applicable.`
          : `Remise valable jusqu'au ${input.financial.discountExpiresAt.toLocaleDateString('fr-FR')}.`,
      ),
    );
  }

  // --------------------------- Dimensionnement -----------------------------
  let sizingStatus: CheckStatus = 'OK';
  let sizingDetail = 'Dimensionnement réalisé et conforme.';
  if (!input.sizing.performed) {
    sizingStatus = 'ATTENTION';
    sizingDetail = "Aucun dimensionnement n'a été enregistré pour ce projet.";
  } else if (input.sizing.status === 'PARAMETRAGE_REQUIS') {
    sizingStatus = 'ATTENTION';
    sizingDetail =
      'PARAMÉTRAGE / VALIDATION REQUIS : les paramètres de dimensionnement ne sont pas complets. La note technique ne peut pas être émise en l\'état.';
  } else if (input.sizing.status === 'VALIDATION_TECHNIQUE_REQUISE') {
    sizingStatus = 'ATTENTION';
    sizingDetail =
      "VALIDATION TECHNIQUE REQUISE : la référence proposée doit être confirmée par le référent technique avant installation.";
  }
  checks.push(check('DIMENSIONNEMENT', 'Dimensionnement réalisé', sizingStatus, sizingDetail));

  // ------------------------------- Paiement --------------------------------
  if (input.paymentMethod === 'ESPECES') {
    const overLimit = input.financial.remainingCostCents >= input.cashPaymentLimitCents;
    checks.push(
      check(
        'PAIEMENT_ESPECES',
        'Règlement en espèces dans la limite autorisée',
        overLimit ? 'BLOQUANT' : 'OK',
        overLimit
          ? `Le règlement en espèces n'est prévu que pour un montant inférieur à ${input.cashPaymentLimitCents / 100} €. Reste à charge : ${input.financial.remainingCostCents / 100} €.`
          : `Montant compatible avec la limite de ${input.cashPaymentLimitCents / 100} €.`,
      ),
    );
  } else if (!input.paymentMethod) {
    checks.push(
      check('PAIEMENT_MODE', 'Mode de règlement choisi', 'ATTENTION', "Le mode de règlement n'est pas renseigné."),
    );
  }

  // ------------------- Textes contractuels non validés ---------------------
  if (input.unvalidatedTexts.length > 0) {
    checks.push(
      check(
        'TEXTES_CONTRACTUELS',
        'Textes contractuels validés',
        'ATTENTION',
        `VALIDATION CONTRACTUELLE REQUISE pour : ${input.unvalidatedTexts.join(', ')}. Ces textes ne figurent pas sur le devis tant qu'ils ne sont pas validés.`,
      ),
    );
  }

  const blockingCount = checks.filter((c) => c.status === 'BLOQUANT').length;
  const warningCount = checks.filter((c) => c.status === 'ATTENTION').length;

  return { checks, canSign: blockingCount === 0, blockingCount, warningCount };
}
