import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { urlQr } from '@/lib/prospection/crm';
import { versCsv } from '@/lib/prospection/csv';
import { baseQr, reponseCsv, slug } from '../../../commun';

/** Rues d'une vague, pour l'imprimeur et le boîtage. Aucune donnée personnelle. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user || !can(user.role, 'prospect:manage')) {
    return new NextResponse('Accès refusé', { status: 403 });
  }
  const { id } = await params;
  const vague = await prisma.vague.findUnique({ where: { id }, select: { id: true, nom: true } });
  if (!vague) return new NextResponse('Vague introuvable', { status: 404 });

  const base = await baseQr();
  if (base instanceof NextResponse) return base;
  const zones = await prisma.zoneProspection.findMany({
    where: { vagueId: id },
    orderBy: [{ codePostal: 'asc' }, { commune: 'asc' }, { rue: 'asc' }],
    select: { codeZone: true, commune: true, codePostal: true, rue: true, logements: true },
  });
  const lignes = zones.map((z) => ({ ...z, url_qr: urlQr(base, z.codeZone) }));
  const csv = versCsv(lignes, ['codeZone', 'commune', 'codePostal', 'rue', 'logements', 'url_qr']);

  await audit({
    userId: user.id,
    action: 'PROSPECTION_EXPORT_ZONES',
    entity: 'Vague',
    entityId: id,
    after: { rues: zones.length },
  });
  return reponseCsv(csv, `rues-${slug(vague.nom)}.csv`);
}
