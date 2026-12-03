import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { urlQr } from '@/lib/prospection/crm';
import { versCsv } from '@/lib/prospection/csv';
import { baseQr, reponseCsv, slug } from '../../../commun';

const LOT = 5000;

/**
 * Adresses des rues d'une vague (courrier adressé). Traitement de données
 * personnelles : journalisé, et toute adresse de la liste d'opposition est
 * écartée au moment de l'export.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user || !can(user.role, 'prospect:manage')) {
    return new NextResponse('Accès refusé', { status: 403 });
  }
  const { id } = await params;
  const vague = await prisma.vague.findUnique({ where: { id }, select: { id: true, nom: true } });
  if (!vague) return new NextResponse('Vague introuvable', { status: 404 });

  const base = await baseQr(request);
  const adresses = await prisma.adresseProspection.findMany({
    where: { zone: { vagueId: id } },
    orderBy: [{ codePostal: 'asc' }, { commune: 'asc' }, { adresse: 'asc' }],
    select: { cle: true, adresse: true, codePostal: true, commune: true, codeZone: true },
  });

  const opposees = new Set<string>();
  for (let i = 0; i < adresses.length; i += LOT) {
    const cles = adresses.slice(i, i + LOT).map((a) => a.cle);
    const trouvees = await prisma.oppositionAdresse.findMany({ where: { cle: { in: cles } }, select: { cle: true } });
    for (const o of trouvees) opposees.add(o.cle);
  }

  const lignes = adresses
    .filter((a) => !opposees.has(a.cle))
    .map((a) => ({
      adresse: a.adresse,
      codePostal: a.codePostal,
      commune: a.commune,
      codeZone: a.codeZone,
      url_qr: a.codeZone ? urlQr(base, a.codeZone) : null,
    }));
  const csv = versCsv(lignes, ['adresse', 'codePostal', 'commune', 'codeZone', 'url_qr']);

  await audit({
    userId: user.id,
    action: 'PROSPECTION_EXPORT_ADRESSES',
    entity: 'Vague',
    entityId: id,
    after: { adresses: lignes.length, ecarteesOpposition: opposees.size },
  });
  return reponseCsv(csv, `adresses-${slug(vague.nom)}.csv`);
}
