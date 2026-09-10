'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan, can } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { chargerOpportunite } from '@/lib/server/opportunites';
import { deleteStoredFile, storeFile, validateUpload } from '@/lib/server/storage';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import type { DocumentCategory, DocumentStatus } from '@prisma/client';

export const CATEGORIES_DOCUMENT = [
  'PIECE_IDENTITE',
  'AVIS_IMPOSITION',
  'FICHE_PAIE',
  'JUSTIFICATIF_DOMICILE',
  'FACTURE_ENERGIE',
  'DOCUMENT_AIDES',
  'AUTRE',
] as const;

/**
 * Import de documents administratifs.
 * Ces pièces sont collectées APRÈS l'accord du client : elles ne conditionnent
 * jamais le calcul commercial ni l'édition du devis.
 */
export async function importerDocuments(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'document:write');
  const opportunite = await chargerOpportunite(opportuniteId, user);

  const categorie = String(formData.get('category') ?? 'AUTRE');
  if (!CATEGORIES_DOCUMENT.includes(categorie as (typeof CATEGORIES_DOCUMENT)[number])) {
    return { erreur: 'Catégorie de document inconnue.' };
  }
  const libelle = String(formData.get('label') ?? '').trim() || null;

  const fichiers = formData.getAll('documents').filter((f): f is File => f instanceof File && f.size > 0);
  if (fichiers.length === 0) return { erreur: 'Sélectionnez au moins un fichier.' };

  for (const fichier of fichiers) {
    const erreur = validateUpload(fichier.type, fichier.size);
    if (erreur) return { erreur: `${fichier.name} : ${erreur}` };

    const contenu = Buffer.from(await fichier.arrayBuffer());
    const stocke = await storeFile(contenu, { prefix: 'documents' });

    await prisma.document.create({
      data: {
        customerId: opportunite.customerId,
        opportunityId: opportuniteId,
        category: categorie as DocumentCategory,
        status: 'A_VERIFIER',
        label: libelle,
        storageKey: stocke.storageKey,
        fileName: fichier.name,
        mimeType: fichier.type,
        sizeBytes: stocke.sizeBytes,
        contentHash: stocke.contentHash,
        uploadedById: user.id,
      },
    });
  }

  // Le nom du fichier n'est pas journalisé : il peut contenir des données personnelles.
  await audit({
    userId: user.id,
    action: 'IMPORT_DOCUMENTS',
    entity: 'Document',
    entityId: opportuniteId,
    after: { nombre: fichiers.length, categorie },
  });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  return { succes: `${fichiers.length} document(s) importé(s).` };
}

/** Contrôle d'une pièce par le back-office : reçu / à vérifier / validé / rejeté. */
export async function changerStatutDocument(
  opportuniteId: string,
  documentId: string,
  statut: DocumentStatus,
  note?: string,
): Promise<void> {
  const user = await requireUser();
  if (!can(user.role, 'document:review') && !can(user.role, 'document:write')) {
    throw new Error('Accès refusé.');
  }
  const opportunite = await chargerOpportunite(opportuniteId, user);

  const document = await prisma.document.findFirst({
    where: { id: documentId, opportunityId: opportunite.id },
  });
  if (!document) return;

  // Seul le back-office (ou un administrateur) valide ou rejette une pièce.
  if ((statut === 'VALIDE' || statut === 'REJETE') && !can(user.role, 'document:review')) {
    throw new Error('Seul le back-office peut valider ou rejeter une pièce.');
  }

  await prisma.document.update({
    where: { id: documentId },
    data: {
      status: statut,
      reviewNote: note ?? document.reviewNote,
      reviewedAt: new Date(),
      reviewedById: user.id,
    },
  });

  await audit({
    userId: user.id,
    action: 'CONTROLE_DOCUMENT',
    entity: 'Document',
    entityId: documentId,
    before: { status: document.status },
    after: { status: statut },
  });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}

export async function supprimerDocument(opportuniteId: string, documentId: string): Promise<void> {
  const user = await requireUser();
  assertCan(user.role, 'document:write');
  const opportunite = await chargerOpportunite(opportuniteId, user);

  const document = await prisma.document.findFirst({
    where: { id: documentId, opportunityId: opportunite.id },
  });
  if (!document) return;

  await prisma.document.delete({ where: { id: documentId } });
  if (document.storageKey) await deleteStoredFile(document.storageKey);

  await audit({
    userId: user.id,
    action: 'SUPPRESSION_DOCUMENT',
    entity: 'Document',
    entityId: documentId,
    before: { category: document.category },
  });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}
