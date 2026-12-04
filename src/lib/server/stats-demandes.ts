/**
 * Statistiques des demandes entrantes (Prospect) par canal ou par partenaire.
 *
 * Une demande compte comme signée si son statut est SIGNE OU si elle a été
 * convertie en dossier dont l'opportunité a un statut signé
 * (STATUTS_OPPORTUNITE_SIGNES). Le calcul se fait en UNE requête agrégée
 * (jointure Prospect → Opportunity, GROUP BY) : aucune table n'est chargée
 * en mémoire. L'agrégation finale est faite par la fonction pure
 * `agregerStats` (src/lib/prospection/partenaires.ts).
 */

import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { STATUTS_OPPORTUNITE_SIGNES, agregerStats, type LigneStats, type StatsPartenaire } from '@/lib/prospection/partenaires';

const COLONNES = { canal: Prisma.raw('p."canal"'), partenaireId: Prisma.raw('p."partenaireId"') } as const;

/** Lignes (clé, statut, opportunité signée, nombre) pour la clé demandée. */
export async function lignesStatsDemandes(
  cle: keyof typeof COLONNES,
  filtre: { partenaireIds?: readonly string[] } = {},
): Promise<LigneStats[]> {
  const colonne = COLONNES[cle];
  const conditions: Prisma.Sql[] = [Prisma.sql`${colonne} IS NOT NULL`];
  if (filtre.partenaireIds) {
    if (filtre.partenaireIds.length === 0) return [];
    conditions.push(Prisma.sql`p."partenaireId" IN (${Prisma.join([...filtre.partenaireIds])})`);
  }
  const rows = await prisma.$queryRaw<{ cle: string; status: string; opportuniteSignee: boolean; nombre: number }[]>`
    SELECT ${colonne}::text AS cle,
           p."status"::text AS status,
           COALESCE(o."status"::text IN (${Prisma.join([...STATUTS_OPPORTUNITE_SIGNES])}), false) AS "opportuniteSignee",
           COUNT(*)::int AS nombre
      FROM "Prospect" p
      LEFT JOIN "Opportunity" o ON o."id" = p."opportunityId"
     WHERE ${Prisma.join(conditions, ' AND ')}
     GROUP BY 1, 2, 3`;
  return rows;
}

/** Statistiques (demandes, qualifiées dont signées, signées) par clé. */
export async function statsDemandesPar(
  cle: keyof typeof COLONNES,
  filtre: { partenaireIds?: readonly string[] } = {},
): Promise<Map<string, StatsPartenaire>> {
  return agregerStats(await lignesStatsDemandes(cle, filtre));
}
