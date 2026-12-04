/** Éléments partagés des pages Prospection : libellés, sous-navigation, filtres. */
import Link from 'next/link';
import type { Prisma } from '@prisma/client';

export const STATUT_ZONE: Record<string, { libelle: string; badge: string }> = {
  A_TRAITER: { libelle: 'À traiter', badge: 'badge-neutre' },
  PLANIFIEE: { libelle: 'Planifiée', badge: 'badge-info' },
  DISTRIBUEE: { libelle: 'Distribuée', badge: 'badge-succes' },
  EXCLUE: { libelle: 'Exclue', badge: 'badge-danger' },
};

export const STATUT_VAGUE: Record<string, { libelle: string; badge: string }> = {
  BROUILLON: { libelle: 'Brouillon', badge: 'badge-neutre' },
  VALIDEE: { libelle: 'Validée', badge: 'badge-info' },
  DISTRIBUEE: { libelle: 'Distribuée', badge: 'badge-succes' },
  CLOTUREE: { libelle: 'Clôturée', badge: 'badge-alerte' },
};

export const CANAL_VAGUE: Record<string, string> = {
  BOITAGE: 'Boîtage',
  COURRIER: 'Courrier adressé',
};

export const STATUT_DEMANDE: Record<string, string> = {
  NOUVEAU: 'Nouveau',
  RAPPELE: 'Rappelé',
  QUALIFIE: 'Qualifié',
  SIGNE: 'Signé',
  NON_ELIGIBLE: 'Non éligible',
  OPPOSITION: 'Opposition',
};

export const nf = (n: number | null | undefined, decimales = 0): string =>
  n === null || n === undefined
    ? '—'
    : n.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

export const taux = (t: number | null): string => (t === null ? '—' : `${nf(t, 2)} %`);

const ONGLETS = [
  ['/prospection', 'Tableau de bord'],
  ['/prospection/zones', 'Rues'],
  ['/prospection/vagues', 'Vagues'],
  ['/prospection/acheteurs', 'Acheteurs récents'],
  ['/prospects', 'Demandes'],
  ['/prospection/opposition', 'Opposition'],
] as const;

export function SousNavigation({ actif }: { actif: (typeof ONGLETS)[number][0] }) {
  return (
    <nav aria-label="Prospection" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {ONGLETS.map(([href, libelle]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === actif ? 'page' : undefined}
          className={`btn shrink-0 text-sm ${href === actif ? 'btn-secondaire' : 'btn-discret'}`}
        >
          {libelle}
        </Link>
      ))}
    </nav>
  );
}

export function EnTete({ titre, sousTitre, action }: { titre: string; sousTitre?: string; action?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-encre-900">{titre}</h1>
        {sousTitre && <p className="mt-0.5 text-sm text-encre-500">{sousTitre}</p>}
      </div>
      {action}
    </header>
  );
}

// ------------------------------------------------------------- filtres des rues

export const STATUTS_ZONE = ['A_TRAITER', 'PLANIFIEE', 'DISTRIBUEE', 'EXCLUE'] as const;

export interface FiltresZones {
  departement: string;
  statut: string;
  q: string;
  scoreMin: number | null;
}

function premier(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? '';
}

export function lireFiltres(p: Record<string, string | string[] | undefined>): FiltresZones {
  const departement = premier(p.departement);
  const statut = premier(p.statut);
  const score = Number.parseFloat(premier(p.scoreMin).replace(',', '.'));
  return {
    departement: /^[0-9AB]{2,3}$/.test(departement) ? departement : '',
    statut: (STATUTS_ZONE as readonly string[]).includes(statut) ? statut : '',
    q: premier(p.q).slice(0, 100),
    scoreMin: Number.isFinite(score) ? score : null,
  };
}

export function whereZones(f: FiltresZones): Prisma.ZoneProspectionWhereInput {
  const where: Prisma.ZoneProspectionWhereInput = {};
  if (f.departement) where.departement = f.departement;
  if (f.statut) where.statut = f.statut as (typeof STATUTS_ZONE)[number];
  if (f.scoreMin !== null) where.scoreMoyen = { gte: f.scoreMin };
  if (f.q) {
    where.OR = [
      { commune: { contains: f.q, mode: 'insensitive' } },
      { rue: { contains: f.q, mode: 'insensitive' } },
      { codePostal: { startsWith: f.q } },
    ];
  }
  return where;
}

export function requeteFiltres(f: FiltresZones, extra: Record<string, string> = {}): string {
  const s = new URLSearchParams();
  if (f.departement) s.set('departement', f.departement);
  if (f.statut) s.set('statut', f.statut);
  if (f.q) s.set('q', f.q);
  if (f.scoreMin !== null) s.set('scoreMin', String(f.scoreMin));
  for (const [k, v] of Object.entries(extra)) s.set(k, v);
  const t = s.toString();
  return t ? `?${t}` : '';
}
