'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { eurosToCents } from '@/lib/money';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';

/**
 * Console d'administration.
 *
 * Toute modification est HISTORISÉE : ancienne valeur, nouvelle valeur,
 * utilisateur, date/heure et motif. Les devis déjà émis conservent le barème
 * de leur date de création : rien ici n'a d'effet rétroactif.
 */

const motif = (formData: FormData) => String(formData.get('reason') ?? '').trim() || null;

// ------------------------------- Paramètres ---------------------------------

export async function modifierParametre(
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'admin:settings');

  const key = String(formData.get('key') ?? '');
  const value = String(formData.get('value') ?? '').trim();

  const parametre = await prisma.setting.findUnique({ where: { key } });
  if (!parametre) return { erreur: 'Paramètre inconnu.' };

  // Contrôle de type : on refuse une valeur incohérente plutôt que de la corriger.
  if (parametre.type === 'INT' && value !== '' && !/^-?\d+$/.test(value)) {
    return { erreur: `« ${parametre.label} » attend un nombre entier.` };
  }
  if (parametre.type === 'BOOLEAN' && !['true', 'false'].includes(value)) {
    return { erreur: `« ${parametre.label} » attend oui ou non.` };
  }
  if (parametre.type === 'JSON' && value !== '') {
    try {
      JSON.parse(value);
    } catch {
      return { erreur: `« ${parametre.label} » attend du JSON valide.` };
    }
  }

  await prisma.setting.update({
    where: { key },
    data: {
      value,
      updatedById: user.id,
      // Une valeur renseignée lève le marqueur « à valider ».
      requiresValidation: parametre.requiresValidation && value === '',
    },
  });

  await audit({
    userId: user.id,
    action: 'MODIFICATION_PARAMETRE',
    entity: 'Setting',
    entityId: parametre.id,
    before: { key, value: parametre.value },
    after: { key, value },
    reason: motif(formData),
  });

  revalidatePath('/admin', 'layout');
  return { succes: `« ${parametre.label} » enregistré.` };
}

// --------------------------------- Tarifs -----------------------------------

const tarifSchema = z.object({
  id: z.string().min(1),
  amountEuros: z.string().min(1),
  label: z.string().trim().min(1).max(160),
});

/**
 * Modifier un tarif crée une NOUVELLE version datée et clôture l'ancienne.
 * Les devis émis avant ce jour conservent l'ancien montant grâce à leur
 * snapshot ; le barème historique reste consultable.
 */
export async function modifierTarif(_prev: EtatFormulaire, formData: FormData): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'admin:pricing');

  const parsed = tarifSchema.safeParse({
    id: formData.get('id'),
    amountEuros: String(formData.get('amountEuros') ?? '').replace(',', '.'),
    label: formData.get('label'),
  });
  if (!parsed.success) return { erreur: 'Saisie invalide.' };

  let amountCents: number;
  try {
    amountCents = eurosToCents(parsed.data.amountEuros);
  } catch {
    return { erreur: 'Montant invalide. Exemple attendu : 16390 ou 16390,00.' };
  }
  if (amountCents < 0) return { erreur: 'Le montant ne peut pas être négatif.' };

  const ancien = await prisma.priceRule.findUnique({ where: { id: parsed.data.id } });
  if (!ancien) return { erreur: 'Tarif introuvable.' };
  if (ancien.amountCents === amountCents && ancien.label === parsed.data.label) {
    return { succes: 'Aucun changement.' };
  }

  const maintenant = new Date();
  await prisma.$transaction([
    // L'ancienne version est clôturée, jamais écrasée.
    prisma.priceRule.update({
      where: { id: ancien.id },
      data: { active: false, validUntil: maintenant },
    }),
    prisma.priceRule.create({
      data: {
        code: ancien.code,
        label: parsed.data.label,
        kind: ancien.kind,
        systemType: ancien.systemType,
        amountCents,
        vatRateBps: ancien.vatRateBps,
        conditions: ancien.conditions ?? undefined,
        description: ancien.description,
        validFrom: maintenant,
        active: true,
        version: ancien.version + 1,
      },
    }),
  ]);

  await audit({
    userId: user.id,
    action: 'MODIFICATION_TARIF',
    entity: 'PriceRule',
    entityId: ancien.id,
    before: { code: ancien.code, label: ancien.label, amountCents: ancien.amountCents, version: ancien.version },
    after: { code: ancien.code, label: parsed.data.label, amountCents, version: ancien.version + 1 },
    reason: motif(formData),
  });

  revalidatePath('/admin', 'layout');
  return { succes: `Tarif « ${parsed.data.label} » mis à jour (version ${ancien.version + 1}).` };
}

// ---------------------------- Remise commerciale ----------------------------

export async function modifierRemise(_prev: EtatFormulaire, formData: FormData): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'admin:pricing');

  const id = String(formData.get('id') ?? '');
  const label = String(formData.get('label') ?? '').trim();
  const validityDays = Number.parseInt(String(formData.get('validityDays') ?? ''), 10);

  let amountCents: number;
  try {
    amountCents = eurosToCents(String(formData.get('amountEuros') ?? '').replace(',', '.'));
  } catch {
    return { erreur: 'Montant invalide.' };
  }
  if (!label) return { erreur: 'Le libellé est obligatoire.' };
  if (!Number.isInteger(validityDays) || validityDays < 1) return { erreur: 'Durée de validité invalide.' };

  // Garde-fou : le libellé doit rester explicitement commercial, pour ne
  // jamais être confondu avec une aide publique.
  if (!/remise commerciale/i.test(label)) {
    return {
      erreur:
        "Le libellé doit contenir « Remise commerciale » afin de ne pas être confondu avec une aide publique (MaPrimeRénov', CEE, subvention).",
    };
  }

  const ancienne = await prisma.discount.findUnique({ where: { id } });
  if (!ancienne) return { erreur: 'Remise introuvable.' };

  const maintenant = new Date();
  await prisma.$transaction([
    prisma.discount.update({ where: { id }, data: { active: false, validUntil: maintenant } }),
    prisma.discount.create({
      data: {
        code: ancienne.code,
        label,
        amountCents,
        validityDays,
        systemType: ancienne.systemType,
        description: ancienne.description,
        validFrom: maintenant,
        active: true,
        version: ancienne.version + 1,
      },
    }),
  ]);

  await audit({
    userId: user.id,
    action: 'MODIFICATION_REMISE',
    entity: 'Discount',
    entityId: id,
    before: { label: ancienne.label, amountCents: ancienne.amountCents, validityDays: ancienne.validityDays },
    after: { label, amountCents, validityDays },
    reason: motif(formData),
  });

  revalidatePath('/admin', 'layout');
  return { succes: 'Remise commerciale mise à jour.' };
}

// -------------------------------- Barèmes -----------------------------------

export async function modifierMontantAide(
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'admin:aids');

  const id = String(formData.get('id') ?? '');
  let amountCents: number;
  try {
    amountCents = eurosToCents(String(formData.get('amountEuros') ?? '').replace(',', '.'));
  } catch {
    return { erreur: 'Montant invalide.' };
  }

  const ancien = await prisma.aidAmount.findUnique({ where: { id }, include: { scheme: true } });
  if (!ancien) return { erreur: 'Montant introuvable.' };

  await prisma.aidAmount.update({ where: { id }, data: { amountCents } });
  await audit({
    userId: user.id,
    action: 'MODIFICATION_BAREME_AIDE',
    entity: 'AidAmount',
    entityId: id,
    before: { scheme: ancien.scheme.code, profile: ancien.profile, amountCents: ancien.amountCents },
    after: { scheme: ancien.scheme.code, profile: ancien.profile, amountCents },
    reason: motif(formData),
  });

  revalidatePath('/admin', 'layout');
  return { succes: `Montant ${ancien.profile} mis à jour.` };
}

export async function renseignerOperateurCee(
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'admin:aids');

  const id = String(formData.get('id') ?? '');
  const operator = String(formData.get('operator') ?? '').trim() || null;
  const campaign = String(formData.get('campaign') ?? '').trim() || null;
  const sourceReference = String(formData.get('sourceReference') ?? '').trim() || null;

  const scheme = await prisma.aidScheme.findUnique({ where: { id } });
  if (!scheme) return { erreur: 'Barème introuvable.' };

  await prisma.aidScheme.update({ where: { id }, data: { operator, campaign, sourceReference } });
  await audit({
    userId: user.id,
    action: 'MAJ_OPERATEUR_CEE',
    entity: 'AidScheme',
    entityId: id,
    before: { operator: scheme.operator, campaign: scheme.campaign },
    after: { operator, campaign },
    reason: motif(formData),
  });

  revalidatePath('/admin', 'layout');
  return { succes: 'Barème CEE mis à jour.' };
}

// ------------------------ Paramètres de dimensionnement ----------------------

/**
 * Renseigner un coefficient de déperdition. Il n'est utilisable pour une note
 * Air/Eau opposable qu'une fois VALIDÉ par le référent technique.
 */
export async function modifierCoefficient(
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'admin:settings');

  const id = String(formData.get('id') ?? '');
  const brut = String(formData.get('coefficient') ?? '').trim().replace(',', '.');
  const valider = String(formData.get('validate') ?? '') === 'true';

  const ancien = await prisma.sizingCoefficient.findUnique({ where: { id } });
  if (!ancien) return { erreur: 'Coefficient introuvable.' };

  let coefficientMilli: number | null = null;
  if (brut !== '') {
    const valeur = Number.parseFloat(brut);
    if (!Number.isFinite(valeur) || valeur <= 0 || valeur > 10) {
      return { erreur: 'Coefficient invalide (attendu entre 0 et 10 W/(m³·K)).' };
    }
    coefficientMilli = Math.round(valeur * 1000);
  }

  await prisma.sizingCoefficient.update({
    where: { id },
    data: {
      coefficientMilli,
      // Une valeur vide ne peut pas être « validée ».
      technicallyValidated: valider && coefficientMilli !== null,
      validatedBy: valider && coefficientMilli !== null ? `${user.firstName} ${user.lastName}` : null,
      validatedAt: valider && coefficientMilli !== null ? new Date() : null,
      sourceReference: String(formData.get('sourceReference') ?? '').trim() || ancien.sourceReference,
    },
  });

  await audit({
    userId: user.id,
    action: 'MAJ_COEFFICIENT_DIMENSIONNEMENT',
    entity: 'SizingCoefficient',
    entityId: id,
    before: { coefficientMilli: ancien.coefficientMilli, validated: ancien.technicallyValidated },
    after: { coefficientMilli, validated: valider && coefficientMilli !== null },
    reason: motif(formData),
  });

  revalidatePath('/admin', 'layout');
  return { succes: 'Coefficient enregistré.' };
}

export async function modifierZoneClimatique(
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'admin:settings');

  const id = String(formData.get('id') ?? '');
  const brut = String(formData.get('baseTemp') ?? '').trim().replace(',', '.');
  const departements = String(formData.get('departments') ?? '')
    .split(/[,\s]+/)
    .map((d) => d.trim().toUpperCase())
    .filter(Boolean);
  const valider = String(formData.get('validate') ?? '') === 'true';

  const ancienne = await prisma.climateBaseTemperature.findUnique({ where: { id } });
  if (!ancienne) return { erreur: 'Zone introuvable.' };

  let baseTempDeciC: number | null = null;
  if (brut !== '') {
    const valeur = Number.parseFloat(brut);
    if (!Number.isFinite(valeur) || valeur < -30 || valeur > 20) {
      return { erreur: 'Température de base invalide (attendue entre -30 et 20 °C).' };
    }
    baseTempDeciC = Math.round(valeur * 10);
  }

  await prisma.climateBaseTemperature.update({
    where: { id },
    data: {
      baseTempDeciC,
      departments: departements,
      technicallyValidated: valider && baseTempDeciC !== null,
      validatedBy: valider && baseTempDeciC !== null ? `${user.firstName} ${user.lastName}` : null,
      validatedAt: valider && baseTempDeciC !== null ? new Date() : null,
      sourceReference: String(formData.get('sourceReference') ?? '').trim() || ancienne.sourceReference,
    },
  });

  await audit({
    userId: user.id,
    action: 'MAJ_ZONE_CLIMATIQUE',
    entity: 'ClimateBaseTemperature',
    entityId: id,
    before: { baseTempDeciC: ancienne.baseTempDeciC, validated: ancienne.technicallyValidated },
    after: { baseTempDeciC, validated: valider && baseTempDeciC !== null, departements },
    reason: motif(formData),
  });

  revalidatePath('/admin', 'layout');
  return { succes: 'Zone climatique enregistrée.' };
}

// ---------------------------------- Textes ----------------------------------

export async function modifierTexte(_prev: EtatFormulaire, formData: FormData): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'admin:settings');

  const id = String(formData.get('id') ?? '');
  const content = String(formData.get('content') ?? '').trim();
  const valider = String(formData.get('validate') ?? '') === 'true';
  const activer = String(formData.get('active') ?? '') === 'true';

  const ancien = await prisma.textTemplate.findUnique({ where: { id } });
  if (!ancien) return { erreur: 'Texte introuvable.' };

  // Un texte contractuel ne peut être activé qu'une fois validé.
  if (activer && ancien.requiresLegalValidation && !valider && !ancien.validatedAt) {
    return {
      erreur:
        "Ce texte exige une validation contractuelle : cochez la validation avant de l'activer sur les devis.",
    };
  }

  await prisma.textTemplate.update({
    where: { id },
    data: {
      content,
      active: activer,
      version: content !== ancien.content ? ancien.version + 1 : ancien.version,
      validatedBy: valider ? `${user.firstName} ${user.lastName}` : ancien.validatedBy,
      validatedAt: valider ? new Date() : ancien.validatedAt,
    },
  });

  await audit({
    userId: user.id,
    action: 'MODIFICATION_TEXTE',
    entity: 'TextTemplate',
    entityId: id,
    before: { code: ancien.code, active: ancien.active, version: ancien.version },
    after: { code: ancien.code, active: activer, validated: valider },
    reason: motif(formData),
  });

  revalidatePath('/admin', 'layout');
  return { succes: `Texte « ${ancien.label} » enregistré.` };
}

// --------------------------------- Produits ---------------------------------

export async function basculerProduit(id: string, actif: boolean): Promise<void> {
  const user = await requireUser();
  assertCan(user.role, 'admin:catalog');

  const produit = await prisma.product.findUnique({ where: { id } });
  if (!produit) return;

  await prisma.product.update({ where: { id }, data: { active: actif } });
  await audit({
    userId: user.id,
    action: 'BASCULE_PRODUIT',
    entity: 'Product',
    entityId: id,
    before: { commercialRef: produit.commercialRef, active: produit.active },
    after: { commercialRef: produit.commercialRef, active: actif },
  });
  revalidatePath('/admin', 'layout');
}

/** Saisie d'un point de performance constructeur (puissance disponible). */
export async function ajouterPointPerformance(
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'admin:catalog');

  const productId = String(formData.get('productId') ?? '');
  const outdoor = Number.parseFloat(String(formData.get('outdoorTempC') ?? '').replace(',', '.'));
  const flow = Number.parseInt(String(formData.get('flowTempC') ?? ''), 10);
  const power = Number.parseInt(String(formData.get('availablePowerW') ?? ''), 10);
  const source = String(formData.get('sourceDocument') ?? '').trim() || null;

  if (!Number.isFinite(outdoor) || !Number.isInteger(flow) || !Number.isInteger(power) || power <= 0) {
    return { erreur: 'Saisie invalide : température extérieure, température de départ et puissance sont requises.' };
  }
  if (!source) {
    return { erreur: 'Indiquez la source documentaire constructeur : aucune valeur technique sans source.' };
  }

  const produit = await prisma.product.findUnique({ where: { id: productId } });
  if (!produit) return { erreur: 'Produit introuvable.' };

  await prisma.productPerformancePoint.upsert({
    where: {
      productId_outdoorTempDeciC_flowTempC: {
        productId,
        outdoorTempDeciC: Math.round(outdoor * 10),
        flowTempC: flow,
      },
    },
    create: {
      productId,
      outdoorTempDeciC: Math.round(outdoor * 10),
      flowTempC: flow,
      availablePowerW: power,
      sourceDocument: source,
    },
    update: { availablePowerW: power, sourceDocument: source },
  });

  await audit({
    userId: user.id,
    action: 'AJOUT_POINT_PERFORMANCE',
    entity: 'Product',
    entityId: productId,
    after: { reference: produit.commercialRef, outdoor, flow, power, source },
  });

  revalidatePath('/admin', 'layout');
  return { succes: `Point de performance enregistré pour ${produit.commercialRef}.` };
}
