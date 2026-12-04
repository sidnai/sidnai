'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { ConversionImpossible, convertirProspectEnDossier } from '@/lib/server/prospects';
import { departementDepuisCodePostal } from '@/lib/geo';
import { champ, clientSchema } from '@/lib/validation/schemas';

const schema = z.object({
  id: z.string().min(1),
  status: z.enum(['NOUVEAU', 'RAPPELE', 'QUALIFIE', 'SIGNE', 'NON_ELIGIBLE', 'OPPOSITION']),
});

export async function changerStatutProspect(formData: FormData): Promise<void> {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const { id, status } = schema.parse(Object.fromEntries(formData));
  const avant = await prisma.prospect.findUniqueOrThrow({ where: { id }, select: { status: true } });

  // Opposition : on efface immédiatement les coordonnées, on garde la trace
  // statistique (code zone, statut) pour le bilan de campagne.
  const data =
    status === 'OPPOSITION'
      ? { status, nom: '—', telephone: '—', email: null, notes: null }
      : { status };
  await prisma.prospect.update({ where: { id }, data });
  await audit({
    userId: user.id,
    action: 'PROSPECT_STATUT',
    entity: 'Prospect',
    entityId: id,
    before: avant,
    after: { status },
  });
  revalidatePath('/prospects');
}

const notesSchema = z.object({
  id: z.string().min(1),
  notes: z.string().max(4000, 'Notes trop longues (4 000 caractères max).'),
});

export async function enregistrerNotesProspect(formData: FormData): Promise<void> {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const { id, notes } = notesSchema.parse({ id: formData.get('id'), notes: formData.get('notes') ?? '' });
  const avant = await prisma.prospect.findUniqueOrThrow({ where: { id }, select: { notes: true, status: true } });
  // Une opposition a effacé les coordonnées : on n'y réécrit rien.
  if (avant.status === 'OPPOSITION') return;
  const texte = notes.trim() || null;
  await prisma.prospect.update({ where: { id }, data: { notes: texte } });
  await audit({
    userId: user.id,
    action: 'PROSPECT_NOTES',
    entity: 'Prospect',
    entityId: id,
    // Pas le contenu des notes dans le journal : il survivrait à une opposition.
    before: { longueur: avant.notes?.length ?? 0 },
    after: { longueur: texte?.length ?? 0 },
  });
  revalidatePath('/prospects');
}

export interface EtatConversion {
  erreur?: string;
}

/** Convertit une demande en dossier client du CRM (Customer + Property + Opportunity). */
export async function convertirProspect(_prev: EtatConversion, formData: FormData): Promise<EtatConversion> {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  assertCan(user.role, 'opportunity:write');

  const id = champ(formData, 'id');
  if (!id) return { erreur: 'Demande introuvable.' };
  const civility = champ(formData, 'civility');
  if (!civility) return { erreur: 'Choisissez la civilité.' };

  const parsed = clientSchema.safeParse({
    civility,
    firstName: champ(formData, 'firstName') ?? '',
    lastName: champ(formData, 'lastName') ?? '',
    phone: champ(formData, 'phone') ?? '',
    email: champ(formData, 'email') ?? '',
    addressLine1: champ(formData, 'addressLine1') ?? '',
    addressLine2: champ(formData, 'addressLine2') ?? undefined,
    postalCode: champ(formData, 'postalCode') ?? '',
    city: champ(formData, 'city') ?? '',
    siteSameAsBilling: true,
  });
  if (!parsed.success) return { erreur: parsed.error.issues[0]?.message ?? 'Saisie invalide.' };
  const d = parsed.data;
  const department = departementDepuisCodePostal(d.postalCode);
  if (!department) return { erreur: 'Code postal invalide : le département ne peut pas être déterminé.' };

  let resultat: Awaited<ReturnType<typeof convertirProspectEnDossier>>;
  try {
    resultat = await convertirProspectEnDossier(
      id,
      {
        civility: d.civility,
        firstName: d.firstName,
        lastName: d.lastName,
        phone: d.phone,
        email: d.email || null,
        addressLine1: d.addressLine1,
        addressLine2: d.addressLine2 || null,
        postalCode: d.postalCode,
        city: d.city,
        department,
      },
      user.id,
    );
  } catch (e) {
    if (e instanceof ConversionImpossible) return { erreur: e.message };
    throw e;
  }

  await audit({
    userId: user.id,
    action: 'PROSPECT_CONVERSION',
    entity: 'Prospect',
    entityId: id,
    after: { ...resultat, status: 'QUALIFIE' },
  });
  await audit({
    userId: user.id,
    action: 'CREATION',
    entity: 'Opportunity',
    entityId: resultat.opportunityId,
    after: { reference: resultat.reference, depuisProspect: id },
  });
  revalidatePath('/prospects');
  revalidatePath('/');
  redirect(`/opportunites/${resultat.opportunityId}/client`);
}
