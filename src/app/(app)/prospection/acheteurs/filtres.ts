/** Filtres de la liste « Acheteurs récents » (canal 2), partagés par la page et ses actions. */
import type { Prisma } from '@prisma/client';

export const ETIQUETTES_CIBLES = ['E', 'F', 'G'] as const;
export const ENERGIES_CIBLES = ['FIOUL', 'GAZ', 'GPL', 'CHARBON'] as const;
export const AFFECTATIONS = ['', 'LIBRES', 'AFFECTEES'] as const;

export interface FiltresAcheteurs {
  departement: string;
  /** Mois d'achat AAAA-MM */
  mois: string;
  etiquette: string;
  energie: string;
  scoreMin: number | null;
  affectation: (typeof AFFECTATIONS)[number];
}

function premier(v: string | string[] | undefined | null): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? '';
}

export function lireFiltresAcheteurs(p: Record<string, string | string[] | undefined | null>): FiltresAcheteurs {
  const departement = premier(p.departement).toUpperCase();
  const mois = premier(p.mois);
  const etiquette = premier(p.etiquette).toUpperCase();
  const energie = premier(p.energie).toUpperCase();
  const score = Number.parseFloat(premier(p.scoreMin).replace(',', '.'));
  const affectation = premier(p.affectation);
  return {
    departement: /^[0-9AB]{2,3}$/.test(departement) ? departement : '',
    mois: /^\d{4}-(0[1-9]|1[0-2])$/.test(mois) ? mois : '',
    etiquette: (ETIQUETTES_CIBLES as readonly string[]).includes(etiquette) ? etiquette : '',
    energie: (ENERGIES_CIBLES as readonly string[]).includes(energie) ? energie : '',
    scoreMin: Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : null,
    affectation: (AFFECTATIONS as readonly string[]).includes(affectation) ? (affectation as FiltresAcheteurs['affectation']) : '',
  };
}

/** Bornes UTC [début ; fin[ d'un mois AAAA-MM. */
export function bornesMois(mois: string): { gte: Date; lt: Date } {
  const [a, m] = mois.split('-').map(Number) as [number, number];
  return { gte: new Date(Date.UTC(a, m - 1, 1)), lt: new Date(Date.UTC(a, m, 1)) };
}

/**
 * Adresse dont la RUE n'est dans aucune vague : sans code zone, ou rue sans
 * vague. Une adresse du canal 1 basculée au canal 2 garde son code zone ; si
 * sa rue est déjà dans une vague, la maison recevra le courrier de la rue et
 * ne doit pas être sollicitée une seconde fois par affectation directe.
 */
export const rueSansVague: Prisma.AdresseProspectionWhereInput = { OR: [{ codeZone: null }, { zone: { vagueId: null } }] };

/** Adresse « sans vague » : ni affectée directement, ni par sa rue. */
export const sansVague: Prisma.AdresseProspectionWhereInput = { vagueId: null, ...rueSansVague };

/** Adresse dans une vague : affectée directement ou par sa rue. */
export const dansUneVague: Prisma.AdresseProspectionWhereInput = { OR: [{ vagueId: { not: null } }, { zone: { vagueId: { not: null } } }] };

export function whereAcheteurs(f: FiltresAcheteurs): Prisma.AdresseProspectionWhereInput {
  const where: Prisma.AdresseProspectionWhereInput = { source: 'ACHAT_DVF' };
  if (f.departement) where.departement = f.departement;
  if (f.mois) where.dateAchat = bornesMois(f.mois);
  if (f.etiquette) where.etiquette = f.etiquette;
  if (f.energie) where.energie = f.energie;
  if (f.scoreMin !== null) where.score = { gte: f.scoreMin };
  if (f.affectation === 'LIBRES') Object.assign(where, sansVague);
  if (f.affectation === 'AFFECTEES') where.AND = [dansUneVague];
  return where;
}

export function requeteAcheteurs(f: FiltresAcheteurs, extra: Record<string, string> = {}): string {
  const s = new URLSearchParams();
  if (f.departement) s.set('departement', f.departement);
  if (f.mois) s.set('mois', f.mois);
  if (f.etiquette) s.set('etiquette', f.etiquette);
  if (f.energie) s.set('energie', f.energie);
  if (f.scoreMin !== null) s.set('scoreMin', String(f.scoreMin));
  if (f.affectation) s.set('affectation', f.affectation);
  for (const [k, v] of Object.entries(extra)) s.set(k, v);
  const t = s.toString();
  return t ? `?${t}` : '';
}
