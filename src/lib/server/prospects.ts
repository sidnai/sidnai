/**
 * Conversion d'une demande du simulateur (Prospect) en dossier du CRM :
 * Customer + Property + Opportunity, dans une seule transaction.
 *
 * Reprend la création faite par `creerOpportunite` (opportunites/actions.ts),
 * avec en plus le lien retour vers la demande. Pas de Household : le RFR n'a
 * jamais été conservé, le foyer se remplit depuis l'avis d'imposition dans le
 * parcours normal.
 */

import 'server-only';
import { prisma } from '@/lib/db';
import { genererReference } from './opportunites';
import type { Civility } from '@prisma/client';

export interface DonneesConversion {
  civility: Civility;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  addressLine1: string;
  addressLine2: string | null;
  postalCode: string;
  city: string;
  department: string;
}

export class ConversionImpossible extends Error {}

export async function convertirProspectEnDossier(
  prospectId: string,
  donnees: DonneesConversion,
  userId: string,
): Promise<{ opportunityId: string; customerId: string; reference: string }> {
  const reference = await genererReference();

  return prisma.$transaction(async (tx) => {
    const prospect = await tx.prospect.findUnique({ where: { id: prospectId } });
    if (!prospect) throw new ConversionImpossible('Demande introuvable.');
    if (prospect.opportunityId || prospect.convertiLe) {
      throw new ConversionImpossible('Cette demande a déjà été convertie en dossier.');
    }
    if (prospect.status === 'OPPOSITION' || prospect.status === 'NON_ELIGIBLE') {
      throw new ConversionImpossible('Une demande en opposition ou non éligible ne peut pas être convertie.');
    }

    const customer = await tx.customer.create({
      data: {
        civility: donnees.civility,
        firstName: donnees.firstName,
        lastName: donnees.lastName,
        phone: donnees.phone,
        email: donnees.email,
        addressLine1: donnees.addressLine1,
        addressLine2: donnees.addressLine2,
        postalCode: donnees.postalCode,
        city: donnees.city,
        department: donnees.department,
        consentGivenAt: prospect.consentGivenAt,
        consentText: prospect.consentText,
        ownerId: userId,
      },
    });

    const property = await tx.property.create({
      data: {
        customerId: customer.id,
        addressLine1: donnees.addressLine1,
        addressLine2: donnees.addressLine2,
        postalCode: donnees.postalCode,
        city: donnees.city,
        department: donnees.department,
        propertyType: prospect.maison ? 'MAISON' : 'APPARTEMENT',
        existingHeating: prospect.existingHeating,
        electrical: { create: {} },
      },
    });

    const opportunity = await tx.opportunity.create({
      data: {
        reference,
        customerId: customer.id,
        propertyId: property.id,
        ownerId: userId,
        status: 'NOUVEAU',
        visit: { create: {} },
      },
    });

    const commentaire = [
      `Demande simulateur du ${prospect.createdAt.toLocaleDateString('fr-FR')}`,
      prospect.codeZone ? `zone ${prospect.codeZone}` : null,
      `profil estimé ${prospect.profilEstime} (déclaratif, à vérifier sur l’avis d’imposition)`,
      `${prospect.peopleCount} pers.`,
      prospect.notes ? `notes : ${prospect.notes}` : null,
    ]
      .filter(Boolean)
      .join(' · ');

    await tx.opportunityStatusHistory.create({
      data: { opportunityId: opportunity.id, toStatus: 'NOUVEAU', changedById: userId, comment: commentaire },
    });

    // Garde-fou contre une double conversion concurrente.
    const maj = await tx.prospect.updateMany({
      where: { id: prospectId, opportunityId: null, convertiLe: null },
      data: {
        customerId: customer.id,
        opportunityId: opportunity.id,
        convertiLe: new Date(),
        status: 'QUALIFIE',
      },
    });
    if (maj.count !== 1) throw new ConversionImpossible('Cette demande a déjà été convertie en dossier.');

    return { opportunityId: opportunity.id, customerId: customer.id, reference };
  });
}
