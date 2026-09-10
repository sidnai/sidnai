'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { avancerStatut, chargerOpportunite, genererReference } from '@/lib/server/opportunites';
import { departementDepuisCodePostal } from '@/lib/geo';
import { champ, champBool, clientSchema, foyerSchema, logementSchema } from '@/lib/validation/schemas';
import { eurosToCents } from '@/lib/money';
import { calculateAids } from '@/lib/engines/aids';
import { loadAidSchemes } from '@/lib/server/snapshots';
import type { Prisma } from '@prisma/client';

export interface EtatFormulaire {
  erreur?: string;
  succes?: string;
}

function lireClient(formData: FormData) {
  return clientSchema.safeParse({
    civility: champ(formData, 'civility') ?? 'M',
    firstName: champ(formData, 'firstName') ?? '',
    lastName: champ(formData, 'lastName') ?? '',
    phone: champ(formData, 'phone') ?? '',
    email: champ(formData, 'email') ?? '',
    addressLine1: champ(formData, 'addressLine1') ?? '',
    addressLine2: champ(formData, 'addressLine2') ?? undefined,
    postalCode: champ(formData, 'postalCode') ?? '',
    city: champ(formData, 'city') ?? '',
    siteSameAsBilling: champBool(formData, 'siteSameAsBilling') ?? true,
    siteAddressLine1: champ(formData, 'siteAddressLine1') ?? undefined,
    siteAddressLine2: champ(formData, 'siteAddressLine2') ?? undefined,
    sitePostalCode: champ(formData, 'sitePostalCode') ?? '',
    siteCity: champ(formData, 'siteCity') ?? undefined,
  });
}

/** ÉTAPE 1 — création du client, du logement et de l'opportunité en une fois. */
export async function creerOpportunite(
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  const parsed = lireClient(formData);
  if (!parsed.success) return { erreur: parsed.error.issues[0]?.message ?? 'Saisie invalide.' };
  const data = parsed.data;

  const departement = departementDepuisCodePostal(data.postalCode);
  if (!departement) return { erreur: 'Code postal invalide : le département ne peut pas être déterminé.' };

  // Adresse du chantier : identique à la facturation sauf indication contraire.
  const chantier = data.siteSameAsBilling
    ? {
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2 ?? null,
        postalCode: data.postalCode,
        city: data.city,
        department: departement,
      }
    : {
        addressLine1: data.siteAddressLine1 || data.addressLine1,
        addressLine2: data.siteAddressLine2 ?? null,
        postalCode: data.sitePostalCode || data.postalCode,
        city: data.siteCity || data.city,
        department: departementDepuisCodePostal(data.sitePostalCode || data.postalCode) ?? departement,
      };

  const reference = await genererReference();

  const opportunite = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: {
        civility: data.civility,
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        email: data.email || null,
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2 ?? null,
        postalCode: data.postalCode,
        city: data.city,
        department: departement,
        ownerId: user.id,
      },
    });

    const property = await tx.property.create({
      data: { customerId: customer.id, ...chantier, electrical: { create: {} } },
    });

    const created = await tx.opportunity.create({
      data: {
        reference,
        customerId: customer.id,
        propertyId: property.id,
        ownerId: user.id,
        status: 'RDV_EN_COURS',
        visit: { create: {} },
      },
    });

    await tx.opportunityStatusHistory.create({
      data: { opportunityId: created.id, toStatus: 'RDV_EN_COURS', changedById: user.id },
    });

    return created;
  });

  await audit({
    userId: user.id,
    action: 'CREATION',
    entity: 'Opportunity',
    entityId: opportunite.id,
    after: { reference },
  });

  redirect(`/opportunites/${opportunite.id}/logement`);
}

/** Mise à jour de la fiche client depuis l'étape CLIENT. */
export async function enregistrerClient(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  const opportunite = await chargerOpportunite(opportuniteId, user);
  const parsed = lireClient(formData);
  if (!parsed.success) return { erreur: parsed.error.issues[0]?.message ?? 'Saisie invalide.' };
  const data = parsed.data;

  const departement = departementDepuisCodePostal(data.postalCode);
  if (!departement) return { erreur: 'Code postal invalide.' };

  const chantierCp = data.siteSameAsBilling ? data.postalCode : data.sitePostalCode || data.postalCode;
  const chantierDep = departementDepuisCodePostal(chantierCp) ?? departement;

  await prisma.$transaction([
    prisma.customer.update({
      where: { id: opportunite.customerId },
      data: {
        civility: data.civility,
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        email: data.email || null,
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2 ?? null,
        postalCode: data.postalCode,
        city: data.city,
        department: departement,
      },
    }),
    prisma.property.update({
      where: { id: opportunite.propertyId },
      data: {
        addressLine1: data.siteSameAsBilling ? data.addressLine1 : data.siteAddressLine1 || data.addressLine1,
        addressLine2: data.siteSameAsBilling ? data.addressLine2 ?? null : data.siteAddressLine2 ?? null,
        postalCode: chantierCp,
        city: data.siteSameAsBilling ? data.city : data.siteCity || data.city,
        department: chantierDep,
      },
    }),
  ]);

  await audit({ userId: user.id, action: 'MAJ_CLIENT', entity: 'Customer', entityId: opportunite.customerId });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  redirect(`/opportunites/${opportuniteId}/logement`);
}

/** ÉTAPE 2 — logement, émetteurs et installation électrique. */
export async function enregistrerLogement(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  const opportunite = await chargerOpportunite(opportuniteId, user);

  const parsed = logementSchema.safeParse({
    propertyType: champ(formData, 'propertyType'),
    primaryResidence: champBool(formData, 'primaryResidence'),
    livingAreaM2: formData.get('livingAreaM2') ?? '',
    heatedAreaM2: formData.get('heatedAreaM2') ?? '',
    ceilingHeightCm: formData.get('ceilingHeightCm') ?? '',
    constructionYear: formData.get('constructionYear') ?? '',
    insulationLevel: champ(formData, 'insulationLevel'),
    existingHeating: champ(formData, 'existingHeating'),
    emitterType: champ(formData, 'emitterType'),
    targetFlowTempC: formData.get('targetFlowTempC') ?? '',
    domesticHotWater: champ(formData, 'domesticHotWater'),
    climateZoneCode: champ(formData, 'climateZoneCode'),
    powerSupply: champ(formData, 'powerSupply'),
    subscribedPowerKva: formData.get('subscribedPowerKva') ?? '',
    pdlPrm: champ(formData, 'pdlPrm'),
    linkyMeter: champBool(formData, 'linkyMeter'),
    meterSerialNumber: champ(formData, 'meterSerialNumber'),
    panelObservations: champ(formData, 'panelObservations'),
  });

  if (!parsed.success) return { erreur: parsed.error.issues[0]?.message ?? 'Saisie invalide.' };
  const d = parsed.data;

  await prisma.$transaction([
    prisma.property.update({
      where: { id: opportunite.propertyId },
      data: {
        propertyType: d.propertyType,
        primaryResidence: d.primaryResidence,
        livingAreaM2: d.livingAreaM2,
        heatedAreaM2: d.heatedAreaM2,
        ceilingHeightCm: d.ceilingHeightCm,
        constructionYear: d.constructionYear,
        insulationLevel: d.insulationLevel,
        existingHeating: d.existingHeating,
        emitterType: d.emitterType,
        targetFlowTempC: d.targetFlowTempC,
        domesticHotWater: d.domesticHotWater,
        climateZoneCode: d.climateZoneCode,
      },
    }),
    prisma.electricalInstallation.upsert({
      where: { propertyId: opportunite.propertyId },
      create: {
        propertyId: opportunite.propertyId,
        powerSupply: d.powerSupply,
        subscribedPowerKva: d.subscribedPowerKva,
        pdlPrm: d.pdlPrm,
        linkyMeter: d.linkyMeter,
        meterSerialNumber: d.meterSerialNumber,
        panelObservations: d.panelObservations,
      },
      update: {
        powerSupply: d.powerSupply,
        subscribedPowerKva: d.subscribedPowerKva,
        pdlPrm: d.pdlPrm,
        linkyMeter: d.linkyMeter,
        meterSerialNumber: d.meterSerialNumber,
        panelObservations: d.panelObservations,
      },
    }),
  ]);

  await audit({ userId: user.id, action: 'MAJ_LOGEMENT', entity: 'Property', entityId: opportunite.propertyId });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  redirect(`/opportunites/${opportuniteId}/aides`);
}

/** ÉTAPE 3 — foyer : les seules données nécessaires au calcul des aides. */
export async function enregistrerFoyer(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  const opportunite = await chargerOpportunite(opportuniteId, user);

  const parsed = foyerSchema.safeParse({
    peopleCount: formData.get('peopleCount'),
    taxableIncomeEuros: String(formData.get('taxableIncomeEuros') ?? '').replace(/\s/g, '').replace(',', '.'),
    ileDeFrance: champBool(formData, 'ileDeFrance') ?? false,
  });
  if (!parsed.success) return { erreur: parsed.error.issues[0]?.message ?? 'Saisie invalide.' };

  const taxableIncomeCents = eurosToCents(parsed.data.taxableIncomeEuros.toFixed(2));

  await prisma.household.upsert({
    where: { customerId: opportunite.customerId },
    create: {
      customerId: opportunite.customerId,
      peopleCount: parsed.data.peopleCount,
      taxableIncomeCents,
      ileDeFrance: parsed.data.ileDeFrance,
    },
    update: {
      peopleCount: parsed.data.peopleCount,
      taxableIncomeCents,
      ileDeFrance: parsed.data.ileDeFrance,
    },
  });

  // Le calcul d'aides est PERSISTÉ avec le snapshot des barèmes utilisés :
  // c'est lui qui alimente la progression, le dossier technique et le rapport.
  const systemType = opportunite.systemType ?? 'AIR_EAU';
  const schemes = await loadAidSchemes(systemType);
  const aides = calculateAids({
    household: {
      peopleCount: parsed.data.peopleCount,
      taxableIncomeCents,
      ileDeFrance: parsed.data.ileDeFrance,
    },
    systemType,
    heatedAreaM2: opportunite.property.heatedAreaM2,
    includesThermodynamicTank: opportunite.property.domesticHotWater === 'BALLON_THERMODYNAMIQUE',
    incomeThresholdScheme: schemes.incomeThresholds,
    mprScheme: schemes.mpr,
    ceeScheme: schemes.cee,
  });

  await prisma.aidCalculation.create({
    data: {
      opportunityId: opportuniteId,
      peopleCount: parsed.data.peopleCount,
      taxableIncomeCents,
      ileDeFrance: parsed.data.ileDeFrance,
      heatedAreaM2: opportunite.property.heatedAreaM2,
      systemType,
      profile: aides.profile,
      mprAmountCents: aides.mprAmountCents,
      ceeAmountCents: aides.ceeAmountCents,
      totalAidsCents: aides.totalAidsCents,
      warnings: aides.warnings as unknown as Prisma.InputJsonValue,
      schemeSnapshot: aides.schemeSnapshot as unknown as Prisma.InputJsonValue,
    },
  });

  await avancerStatut(opportuniteId, 'SIMULATION_EFFECTUEE', user.id);

  await audit({
    userId: user.id,
    action: 'CALCUL_AIDES',
    entity: 'Household',
    entityId: opportunite.customerId,
    // Le RFR est une donnée sensible : on trace la modification sans recopier le montant.
    after: {
      peopleCount: parsed.data.peopleCount,
      ileDeFrance: parsed.data.ileDeFrance,
      profil: aides.profile,
      totalAidsCents: aides.totalAidsCents,
    },
  });

  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  return { succes: 'Foyer enregistré.' };
}

/** Choix du système : Air/Eau ou Air/Air. */
export async function choisirSysteme(opportuniteId: string, systeme: 'AIR_EAU' | 'AIR_AIR'): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  await chargerOpportunite(opportuniteId, user);
  await prisma.opportunity.update({ where: { id: opportuniteId }, data: { systemType: systeme } });
  await avancerStatut(opportuniteId, 'SIMULATION_EFFECTUEE', user.id);
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}

/**
 * Changement de statut manuel dans le pipeline.
 * Un dossier signé ne peut pas revenir à un état antérieur à la signature :
 * seuls PERDU et ANNULÉ restent possibles, et ils sont historisés.
 */
export async function changerStatutOpportunite(
  opportuniteId: string,
  statut: import('@prisma/client').OpportunityStatus,
  commentaire?: string,
): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  const opportunite = await chargerOpportunite(opportuniteId, user);
  const { changerStatut } = await import('@/lib/server/opportunites');

  const dejaSigne = opportunite.quotes.some((q) => q.versions.some((v) => v.signature));
  const anterieurs = ['NOUVEAU', 'RDV_EN_COURS', 'SIMULATION_EFFECTUEE', 'DEVIS_GENERE', 'DEVIS_ENVOYE'];
  if (dejaSigne && anterieurs.includes(statut)) {
    throw new Error("Ce dossier est signé : son statut ne peut pas revenir à un état antérieur à la signature.");
  }

  await changerStatut(opportuniteId, statut, user.id, commentaire);
  await audit({
    userId: user.id,
    action: 'CHANGEMENT_STATUT',
    entity: 'Opportunity',
    entityId: opportuniteId,
    before: { status: opportunite.status },
    after: { status: statut },
    reason: commentaire ?? null,
  });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}
