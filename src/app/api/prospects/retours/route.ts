import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/rbac';

/**
 * Export des retours de campagne au format attendu par
 * scripts/prospection/bilan-campagne.mts : code_zone ; statut.
 * Aucune coordonnée personnelle n'est exportée.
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
    select: { codeZone: true, status: true },
  });
  const csv = `code_zone;statut\r\n${rows.map((r) => `${r.codeZone};${CORRESPONDANCE[r.status]}`).join('\r\n')}\r\n`;
  return new NextResponse(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="retours-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
