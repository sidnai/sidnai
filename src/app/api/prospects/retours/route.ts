import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/rbac';
import { STATUTS_OPPORTUNITE_SIGNES, estDemandeSignee } from '@/lib/prospection/partenaires';

/**
 * Export des retours de campagne au format attendu par
 * scripts/prospection/bilan-campagne.mts : code_zone ; statut.
 * Aucune coordonnée personnelle n'est exportée.
 *
 * Une demande est exportée SIGNE si son statut est SIGNE ou si l'opportunité
 * issue de sa conversion a atteint un statut signé (STATUTS_OPPORTUNITE_SIGNES).
 */
const CORRESPONDANCE: Record<string, 'REPONSE' | 'QUALIFIE' | 'SIGNE'> = {
  NOUVEAU: 'REPONSE',
  RAPPELE: 'REPONSE',
  NON_ELIGIBLE: 'REPONSE',
  OPPOSITION: 'REPONSE',
  QUALIFIE: 'QUALIFIE',
  SIGNE: 'SIGNE',
};

export async function GET() {
  const user = await getSessionUser();
  if (!user || !can(user.role, 'prospect:manage')) {
    return new NextResponse('Accès refusé', { status: 403 });
  }
  const rows = await prisma.prospect.findMany({
    where: { codeZone: { not: null } },
    select: { codeZone: true, status: true, opportunityId: true },
  });
  // Seules les opportunités liées ET signées sont lues (requête filtrée, pas toute la table).
  const ids = [...new Set(rows.map((r) => r.opportunityId).filter((x): x is string => !!x))];
  const signees = ids.length
    ? new Set(
        (
          await prisma.opportunity.findMany({
            where: { id: { in: ids }, status: { in: [...STATUTS_OPPORTUNITE_SIGNES] } },
            select: { id: true },
          })
        ).map((o) => o.id),
      )
    : new Set<string>();
  const statut = (r: (typeof rows)[number]) =>
    estDemandeSignee(r.status, r.opportunityId && signees.has(r.opportunityId) ? 'SIGNE' : null)
      ? 'SIGNE'
      : CORRESPONDANCE[r.status];
  const csv = `code_zone;statut\r\n${rows.map((r) => `${r.codeZone};${statut(r)}`).join('\r\n')}\r\n`;
  return new NextResponse(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="retours-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
