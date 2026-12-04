/**
 * Bilans de N vagues en une seule série de requêtes groupées : rues, adresses
 * affectées directement (canal 2, code QR DVF-<id>), demandes reçues et
 * dossiers signés. Utilisé par le tableau de bord, la liste et la fiche des
 * vagues, pour que les trois affichent les mêmes chiffres.
 */
import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { bilanVague, lignesBilanVague, type BilanVague } from '@/lib/prospection/crm';
import { codeQrAcheteurs } from '@/lib/prospection/dvf';
import { STATUTS_OPPORTUNITE_SIGNES } from '@/lib/prospection/partenaires';

export interface ZoneBilan {
  codeZone: string;
  vagueId: string;
  logements: number;
  envois: number | null;
}

export interface DemandeBilan {
  codeZone: string | null;
  status: string;
  signee: boolean;
}

export interface BilanVagueComplet {
  vagueId: string;
  nbRues: number;
  /** Maisons cibles des rues */
  maisons: number;
  /** Adresses affectées directement, hors adresses d'une rue de la même vague */
  nbDirectes: number;
  /** Envois directs figés au passage en « distribuée » (null avant) */
  envoisDirects: number | null;
  codeDirect: string;
  bilan: BilanVague;
}

/**
 * Nombre d'adresses affectées directement à chaque vague, SANS celles dont la
 * rue est dans la même vague (elles partent avec la rue, code QR de la rue).
 */
export async function compterDirectes(vagueIds: readonly string[]): Promise<Map<string, number>> {
  if (vagueIds.length === 0) return new Map();
  const lignes = await prisma.$queryRaw<Array<{ vagueId: string; n: number }>>`
    SELECT a."vagueId" AS "vagueId", count(*)::int AS n
      FROM "AdresseProspection" a
      LEFT JOIN "ZoneProspection" z ON z."codeZone" = a."codeZone"
     WHERE a."vagueId" IN (${Prisma.join([...vagueIds])})
       AND z."vagueId" IS DISTINCT FROM a."vagueId"
     GROUP BY a."vagueId"`;
  return new Map(lignes.map((l) => [l.vagueId, l.n]));
}

/** Demandes portant un des codes, avec l'état « signée » de l'opportunité liée. */
export async function demandesDesCodes(codes: readonly string[]): Promise<DemandeBilan[]> {
  if (codes.length === 0) return [];
  const brutes = await prisma.prospect.findMany({
    where: { codeZone: { in: [...codes] } },
    select: { codeZone: true, status: true, opportunityId: true },
  });
  const idsOpp = brutes.map((d) => d.opportunityId).filter((x): x is string => !!x);
  const signees = new Set(
    idsOpp.length
      ? (
          await prisma.opportunity.findMany({
            where: { id: { in: idsOpp }, status: { in: [...STATUTS_OPPORTUNITE_SIGNES] } },
            select: { id: true },
          })
        ).map((o) => o.id)
      : [],
  );
  return brutes.map((d) => ({ codeZone: d.codeZone, status: d.status, signee: !!d.opportunityId && signees.has(d.opportunityId) }));
}

/** Bilans des vagues données, indexés par identifiant de vague. */
export async function bilansVagues(
  vagues: ReadonlyArray<{ id: string; envoisDirects: number | null }>,
): Promise<{ bilans: Map<string, BilanVagueComplet>; zones: ZoneBilan[]; demandes: DemandeBilan[] }> {
  const ids = vagues.map((v) => v.id);
  if (ids.length === 0) return { bilans: new Map(), zones: [], demandes: [] };
  const [zonesBrutes, directes] = await Promise.all([
    prisma.zoneProspection.findMany({
      where: { vagueId: { in: ids } },
      select: { codeZone: true, vagueId: true, logements: true, envois: true },
    }),
    compterDirectes(ids),
  ]);
  const zones = zonesBrutes.map((z) => ({ ...z, vagueId: z.vagueId! }));
  const demandes = await demandesDesCodes([...zones.map((z) => z.codeZone), ...ids.map(codeQrAcheteurs)]);

  const parVague = new Map<string, ZoneBilan[]>();
  for (const z of zones) {
    const l = parVague.get(z.vagueId);
    if (l) l.push(z);
    else parVague.set(z.vagueId, [z]);
  }
  const bilans = new Map<string, BilanVagueComplet>();
  for (const v of vagues) {
    const zv = parVague.get(v.id) ?? [];
    const codeDirect = codeQrAcheteurs(v.id);
    const nbDirectes = directes.get(v.id) ?? 0;
    bilans.set(v.id, {
      vagueId: v.id,
      nbRues: zv.length,
      maisons: zv.reduce((t, z) => t + z.logements, 0),
      nbDirectes,
      envoisDirects: v.envoisDirects,
      codeDirect,
      bilan: bilanVague(lignesBilanVague(zv, { code: codeDirect, nombre: nbDirectes, figees: v.envoisDirects }), demandes),
    });
  }
  return { bilans, zones, demandes };
}
