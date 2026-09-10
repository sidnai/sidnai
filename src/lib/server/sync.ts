/**
 * Réception des opérations différées.
 *
 * L'idempotence est garantie par `clientOpId` : si le réseau coupe entre
 * l'exécution et l'accusé de réception, le commercial rejoue l'opération et
 * le serveur la reconnaît au lieu de créer un doublon.
 */

import { prisma } from '@/lib/db';
import type { Prisma } from '@prisma/client';

export interface ResultatSync {
  statut: 'APPLIQUEE' | 'DEJA_APPLIQUEE' | 'ECHEC';
  message?: string;
}

export async function appliquerOperation(
  userId: string,
  clientOpId: string,
  entity: string,
  operation: string,
  payload: Record<string, unknown>,
  executer: () => Promise<void>,
): Promise<ResultatSync> {
  const existante = await prisma.syncOperation.findUnique({ where: { clientOpId } });
  if (existante?.appliedAt) {
    // Déjà traitée : on renvoie un succès sans réexécuter.
    return { statut: 'DEJA_APPLIQUEE' };
  }

  const enregistrement =
    existante ??
    (await prisma.syncOperation.create({
      data: { clientOpId, userId, entity, operation, payload: payload as Prisma.InputJsonValue },
    }));

  try {
    await executer();
    await prisma.syncOperation.update({
      where: { id: enregistrement.id },
      data: { appliedAt: new Date(), error: null },
    });
    return { statut: 'APPLIQUEE' };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : 'Erreur inconnue';
    await prisma.syncOperation.update({ where: { id: enregistrement.id }, data: { error: message } });
    return { statut: 'ECHEC', message };
  }
}

/** Opérations non appliquées d'un utilisateur, pour affichage. */
export async function operationsEnSouffrance(userId: string) {
  return prisma.syncOperation.findMany({
    where: { userId, appliedAt: null },
    orderBy: { createdAt: 'asc' },
  });
}
