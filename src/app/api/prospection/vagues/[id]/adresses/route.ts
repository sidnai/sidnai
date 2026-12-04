import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { adressesExportVague, urlQr } from '@/lib/prospection/crm';
import { versCsv } from '@/lib/prospection/csv';
import { codeQrAcheteurs } from '@/lib/prospection/dvf';
import { baseQr, reponseCsv, slug } from '../../../commun';

const LOT = 5000;

/**
 * Adresses d'une vague (courrier adressé) : adresses des rues de la vague
 * (canal 1) ET adresses affectées directement à la vague (canal 2, vagueId),
 * chacune une seule fois. Une adresse d'une rue de la vague déjà affectée
 * directement à une AUTRE vague est exclue : elle part avec l'autre vague
 * (voir adressesExportVague). Traitement de données personnelles : journalisé, et
 * toute adresse de la liste d'opposition est écartée au moment de l'export.
 * Le QR code d'une adresse affectée directement porte le code de la vague
 * (DVF-<id>), celui d'une adresse de rue le code de sa rue.
 */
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
  const rues = (await prisma.zoneProspection.findMany({ where: { vagueId: id }, select: { codeZone: true } })).map((z) => z.codeZone);
  const select = { cle: true, adresse: true, codePostal: true, commune: true, codeZone: true, vagueId: true } as const;
  // Deux requêtes indexées (codeZone, puis vagueId) plutôt qu'un OR sur une jointure,
  // qui faisait lire toute la table.
  const [desRues, directes] = await Promise.all([
    rues.length ? prisma.adresseProspection.findMany({ where: { codeZone: { in: rues } }, select }) : Promise.resolve([]),
    prisma.adresseProspection.findMany({ where: { vagueId: id }, select }),
  ]);
  const ruesDeLaVague = new Set(rues);
  const toutes = [...desRues, ...directes].map((a) => ({
    ...a,
    vagueRue: a.codeZone && ruesDeLaVague.has(a.codeZone) ? id : null,
    vagueDirecte: a.vagueId,
  }));
  const codeDirect = codeQrAcheteurs(id);

  const opposees = new Set<string>();
  const cles = [...new Set(toutes.map((a) => a.cle))];
  for (let i = 0; i < cles.length; i += LOT) {
    const trouvees = await prisma.oppositionAdresse.findMany({ where: { cle: { in: cles.slice(i, i + LOT) } }, select: { cle: true } });
    for (const o of trouvees) opposees.add(o.cle);
  }

  const res = adressesExportVague(id, toutes, opposees, codeDirect);
  const lignes = res.lignes.map((a) => ({
    adresse: a.adresse,
    codePostal: a.codePostal,
    commune: a.commune,
    codeZone: a.code,
    url_qr: urlQr(base, a.code),
  }));
  const csv = versCsv(lignes, ['adresse', 'codePostal', 'commune', 'codeZone', 'url_qr']);

  await audit({
    userId: user.id,
    action: 'PROSPECTION_EXPORT_ADRESSES',
    entity: 'Vague',
    entityId: id,
    after: {
      adresses: lignes.length,
      directes: res.lignes.filter((l) => l.directe).length,
      ecarteesOpposition: res.ecarteesOpposition,
      ecarteesAutreVague: res.ecarteesAutreVague,
    },
  });
  return reponseCsv(csv, `adresses-${slug(vague.nom)}.csv`);
}
