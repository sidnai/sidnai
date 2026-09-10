'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { chargerOpportunite } from '@/lib/server/opportunites';
import { storeFile, validateUpload } from '@/lib/server/storage';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import type { PhotoCategory } from '@prisma/client';

const visiteSchema = z.object({
  outdoorUnitLocation: z.string().trim().max(500).nullable(),
  outdoorUnitSupport: z
    .enum(['DALLE_EXISTANTE', 'DALLE_A_CREER', 'EQUERRES_MURALES', 'SUPPORTS_AU_SOL', 'AUTRE'])
    .nullable(),
  outdoorUnitSupportNote: z.string().trim().max(500).nullable(),
  accessConstraints: z.string().trim().max(2000).nullable(),
  pipeRoutingNotes: z.string().trim().max(2000).nullable(),
  comments: z.string().trim().max(4000).nullable(),
});

const vide = (formData: FormData, name: string) => {
  const value = String(formData.get(name) ?? '').trim();
  return value === '' ? null : value;
};

export async function enregistrerVisite(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'opportunity:write');
  const opportunite = await chargerOpportunite(opportuniteId, user);

  const parsed = visiteSchema.safeParse({
    outdoorUnitLocation: vide(formData, 'outdoorUnitLocation'),
    outdoorUnitSupport: vide(formData, 'outdoorUnitSupport'),
    outdoorUnitSupportNote: vide(formData, 'outdoorUnitSupportNote'),
    accessConstraints: vide(formData, 'accessConstraints'),
    pipeRoutingNotes: vide(formData, 'pipeRoutingNotes'),
    comments: vide(formData, 'comments'),
  });
  if (!parsed.success) return { erreur: parsed.error.issues[0]?.message ?? 'Saisie invalide.' };

  await prisma.technicalVisit.upsert({
    where: { opportunityId: opportuniteId },
    create: { opportunityId: opportuniteId, ...parsed.data },
    update: parsed.data,
  });

  await audit({ userId: user.id, action: 'MAJ_VISITE', entity: 'TechnicalVisit', entityId: opportunite.visit?.id });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  return { succes: 'Visite enregistrée.' };
}

const CATEGORIES_PHOTO = [
  'COMPTEUR_LINKY',
  'TABLEAU_ELECTRIQUE',
  'CHAUFFAGE_EXISTANT',
  'CHAUDIERE_PAC_EXISTANTE',
  'EMPLACEMENT_GROUPE_EXTERIEUR',
  'EMPLACEMENT_UNITE_INTERIEURE',
  'BALLON_EXISTANT',
  'RACCORDEMENTS',
  'FACADE',
  'ACCES_CHANTIER',
  'AUTRE',
] as const;

/** Ajout de photos : prise directe depuis l'appareil ou import de fichiers. */
export async function ajouterPhotos(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'opportunity:write');
  const opportunite = await chargerOpportunite(opportuniteId, user);

  const categorie = String(formData.get('category') ?? 'AUTRE');
  if (!CATEGORIES_PHOTO.includes(categorie as (typeof CATEGORIES_PHOTO)[number])) {
    return { erreur: 'Catégorie de photo inconnue.' };
  }
  const legende = vide(formData, 'caption');

  const fichiers = formData.getAll('photos').filter((f): f is File => f instanceof File && f.size > 0);
  if (fichiers.length === 0) return { erreur: 'Sélectionnez au moins une photo.' };

  let visitId = opportunite.visit?.id;
  if (!visitId) {
    const visite = await prisma.technicalVisit.create({ data: { opportunityId: opportuniteId } });
    visitId = visite.id;
  }

  for (const fichier of fichiers) {
    const erreur = validateUpload(fichier.type, fichier.size);
    if (erreur) return { erreur: `${fichier.name} : ${erreur}` };
    if (!fichier.type.startsWith('image/')) {
      return { erreur: `${fichier.name} : seules des images peuvent être ajoutées comme photo.` };
    }

    const contenu = Buffer.from(await fichier.arrayBuffer());
    const stocke = await storeFile(contenu, { prefix: 'photos' });

    await prisma.photo.create({
      data: {
        visitId,
        category: categorie as PhotoCategory,
        caption: legende,
        storageKey: stocke.storageKey,
        mimeType: fichier.type,
        sizeBytes: stocke.sizeBytes,
        uploadedById: user.id,
      },
    });
  }

  await audit({
    userId: user.id,
    action: 'AJOUT_PHOTOS',
    entity: 'Photo',
    entityId: visitId,
    after: { nombre: fichiers.length, categorie },
  });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  return { succes: `${fichiers.length} photo(s) ajoutée(s).` };
}

export async function supprimerPhoto(opportuniteId: string, photoId: string): Promise<void> {
  const user = await requireUser();
  assertCan(user.role, 'opportunity:write');
  const opportunite = await chargerOpportunite(opportuniteId, user);
  if (!opportunite.visit?.photos.some((p) => p.id === photoId)) return;

  const photo = await prisma.photo.delete({ where: { id: photoId } });
  const { deleteStoredFile } = await import('@/lib/server/storage');
  await deleteStoredFile(photo.storageKey);
  await audit({ userId: user.id, action: 'SUPPRESSION_PHOTO', entity: 'Photo', entityId: photoId });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}

/** Annotation simple d'une photo : flèches, cercles et commentaires. */
export async function enregistrerAnnotations(
  opportuniteId: string,
  photoId: string,
  annotations: unknown,
): Promise<void> {
  const user = await requireUser();
  assertCan(user.role, 'opportunity:write');
  const opportunite = await chargerOpportunite(opportuniteId, user);
  if (!opportunite.visit?.photos.some((p) => p.id === photoId)) return;

  await prisma.photo.update({
    where: { id: photoId },
    data: { annotations: annotations as never },
  });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}
