/**
 * Accès aux opportunités, avec application systématique du cloisonnement
 * par commercial lorsqu'il est activé.
 */

import { prisma } from '@/lib/db';
import { opportunityScope } from '@/lib/auth/rbac';
import type { SessionUser } from '@/lib/auth/session';
import { getCrmSettings } from './settings';
import type { EtapeCode } from '@/lib/parcours';

/**
 * Charge une opportunité en appliquant le cloisonnement.
 * Renvoie `null` si elle n'existe pas ou n'est pas accessible : la décision
 * d'afficher un 404 appartient à la page, pas à la couche d'accès aux données.
 */
export async function trouverOpportunite(id: string, user: SessionUser) {
  const settings = await getCrmSettings();
  const scope = opportunityScope(user.role, user.id, settings.enforceOwnerScope);

  const opportunite = await prisma.opportunity.findFirst({
    where: { id, ...scope },
    include: {
      customer: { include: { household: true } },
      property: { include: { electrical: true } },
      owner: { select: { id: true, firstName: true, lastName: true } },
      visit: { include: { rooms: { orderBy: { position: 'asc' } }, photos: true } },
      aidCalculations: { orderBy: { computedAt: 'desc' }, take: 1 },
      sizings: { orderBy: { computedAt: 'desc' }, take: 1, include: { results: true } },
      quotes: {
        orderBy: { createdAt: 'desc' },
        include: {
          versions: {
            orderBy: { versionNumber: 'desc' },
            include: { lines: { orderBy: { position: 'asc' } }, signature: true },
          },
        },
      },
      documents: true,
      tasks: { orderBy: { createdAt: 'asc' } },
      installation: true,
    },
  });

  return opportunite;
}

export type OpportuniteComplete = NonNullable<Awaited<ReturnType<typeof trouverOpportunite>>>;

/** Variante utilisée par les pages : un dossier inaccessible donne un 404. */
export async function chargerOpportunite(id: string, user: SessionUser): Promise<OpportuniteComplete> {
  const opportunite = await trouverOpportunite(id, user);
  if (!opportunite) {
    const { notFound } = await import('next/navigation');
    notFound();
  }
  return opportunite as OpportuniteComplete;
}

/** Devis courant = version la plus récente du devis le plus récent. */
export function devisCourant(opportunite: OpportuniteComplete) {
  const quote = opportunite.quotes[0] ?? null;
  const version = quote?.versions[0] ?? null;
  return { quote, version };
}

/**
 * Détermine les étapes déjà renseignées, pour la barre de progression.
 * Une étape est « complète » quand elle contient les données dont les étapes
 * suivantes ont besoin — pas quand elle a simplement été affichée.
 */
export function etapesCompletes(opportunite: OpportuniteComplete): EtapeCode[] {
  const completes: EtapeCode[] = [];
  const { customer, property } = opportunite;

  if (customer.firstName && customer.lastName && customer.phone && property.addressLine1) {
    completes.push('CLIENT');
  }
  if (property.heatedAreaM2 && property.ceilingHeightCm && property.insulationLevel) {
    completes.push('LOGEMENT');
  }
  if (customer.household && opportunite.aidCalculations.length > 0) {
    completes.push('AIDES');
  }
  if (opportunite.sizings.length > 0) {
    completes.push('DIMENSIONNEMENT');
  }

  const { version } = devisCourant(opportunite);
  if (opportunite.systemType && version) {
    completes.push('SOLUTION', 'PRIX', 'DEVIS');
  }
  if (version?.signature) {
    completes.push('SIGNATURE');
  }
  return completes;
}

/** Génère une référence lisible : RC-2026-0001. */
export async function genererReference(): Promise<string> {
  const annee = new Date().getFullYear();
  const prefixe = `RC-${annee}-`;
  const dernier = await prisma.opportunity.findFirst({
    where: { reference: { startsWith: prefixe } },
    orderBy: { reference: 'desc' },
    select: { reference: true },
  });
  const numero = dernier ? Number.parseInt(dernier.reference.slice(prefixe.length), 10) + 1 : 1;
  return `${prefixe}${String(numero).padStart(4, '0')}`;
}

/** Numéro de devis : DEV-2026-0001. */
export async function genererNumeroDevis(): Promise<string> {
  const annee = new Date().getFullYear();
  const prefixe = `DEV-${annee}-`;
  const dernier = await prisma.quote.findFirst({
    where: { number: { startsWith: prefixe } },
    orderBy: { number: 'desc' },
    select: { number: true },
  });
  const numero = dernier ? Number.parseInt(dernier.number.slice(prefixe.length), 10) + 1 : 1;
  return `${prefixe}${String(numero).padStart(4, '0')}`;
}

/** Change le statut en historisant systématiquement le mouvement. */
export async function changerStatut(
  opportuniteId: string,
  nouveau: import('@prisma/client').OpportunityStatus,
  userId: string,
  commentaire?: string,
): Promise<void> {
  const actuel = await prisma.opportunity.findUnique({
    where: { id: opportuniteId },
    select: { status: true },
  });
  if (!actuel || actuel.status === nouveau) return;

  await prisma.$transaction([
    prisma.opportunity.update({ where: { id: opportuniteId }, data: { status: nouveau } }),
    prisma.opportunityStatusHistory.create({
      data: {
        opportunityId: opportuniteId,
        fromStatus: actuel.status,
        toStatus: nouveau,
        changedById: userId,
        comment: commentaire ?? null,
      },
    }),
  ]);
}

/**
 * Fait avancer le statut sans jamais le faire régresser :
 * un dossier signé ne redevient pas « simulation effectuée ».
 */
const ORDRE_STATUTS: import('@prisma/client').OpportunityStatus[] = [
  'NOUVEAU',
  'RDV_EN_COURS',
  'SIMULATION_EFFECTUEE',
  'DEVIS_GENERE',
  'DEVIS_ENVOYE',
  'SIGNE',
  'DOSSIER_ADMINISTRATIF',
  'VALIDATION_TECHNIQUE',
  'INSTALLATION_PLANIFIEE',
  'INSTALLE',
];

export async function avancerStatut(
  opportuniteId: string,
  cible: import('@prisma/client').OpportunityStatus,
  userId: string,
): Promise<void> {
  const actuel = await prisma.opportunity.findUnique({
    where: { id: opportuniteId },
    select: { status: true },
  });
  if (!actuel) return;
  const indexActuel = ORDRE_STATUTS.indexOf(actuel.status);
  const indexCible = ORDRE_STATUTS.indexOf(cible);
  if (indexActuel === -1 || indexCible === -1 || indexCible <= indexActuel) return;
  await changerStatut(opportuniteId, cible, userId);
}
