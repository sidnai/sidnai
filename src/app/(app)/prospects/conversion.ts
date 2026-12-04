/**
 * Aides pures à la conversion d'une demande du simulateur en dossier client.
 * Aucune dépendance serveur : testées dans tests/prospects-conversion.test.ts.
 */

export interface NomDecoupe {
  firstName: string;
  lastName: string;
}

const MAJUSCULES = /^[A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ'’-]+$/;

/**
 * Découpe le nom saisi librement sur le simulateur (« Jean Dupont »,
 * « DUPONT Jean », « Marie-Claire de La Tour »…) en prénom / nom.
 *
 * Règle retenue (simple, prévisible ; le commercial corrige au besoin dans le
 * formulaire de conversion) :
 * 1. si certains mots sont entièrement en majuscules et d'autres non, les mots
 *    en majuscules forment le nom de famille (usage administratif français) ;
 * 2. sinon, le dernier mot est le nom de famille, le reste le prénom ;
 * 3. un seul mot : c'est le nom de famille, le prénom reste à compléter.
 */
export function decouperNom(saisie: string): NomDecoupe {
  const mots = saisie.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return { firstName: '', lastName: '' };
  if (mots.length === 1) return { firstName: '', lastName: mots[0]! };

  const enMajuscules = mots.filter((m) => MAJUSCULES.test(m));
  if (enMajuscules.length > 0 && enMajuscules.length < mots.length) {
    return {
      firstName: mots.filter((m) => !MAJUSCULES.test(m)).join(' '),
      lastName: enMajuscules.join(' '),
    };
  }
  return { firstName: mots.slice(0, -1).join(' '), lastName: mots[mots.length - 1]! };
}

/** Une demande est convertible si elle ne l'est pas déjà et n'est ni une opposition ni hors cible. */
export function estConvertible(p: { status: string; opportunityId: string | null; convertiLe: Date | null }): boolean {
  return !p.opportunityId && !p.convertiLe && p.status !== 'OPPOSITION' && p.status !== 'NON_ELIGIBLE';
}

/** Filtre de statut de la liste : valeur d'URL → statuts Prisma (null = tous). */
export const FILTRES_STATUT = {
  a_traiter: { libelle: 'À traiter', statuts: ['NOUVEAU', 'RAPPELE'] },
  /** Statut Nouveau ET échéance de rappel dépassée (voir whereRetard). */
  en_retard: { libelle: 'En retard', statuts: ['NOUVEAU'] },
  QUALIFIE: { libelle: 'Qualifiés', statuts: ['QUALIFIE'] },
  SIGNE: { libelle: 'Signés', statuts: ['SIGNE'] },
  NON_ELIGIBLE: { libelle: 'Non éligibles', statuts: ['NON_ELIGIBLE'] },
  OPPOSITION: { libelle: 'Oppositions', statuts: ['OPPOSITION'] },
  tous: { libelle: 'Tous', statuts: null },
} as const satisfies Record<string, { libelle: string; statuts: readonly string[] | null }>;

export type FiltreStatut = keyof typeof FILTRES_STATUT;

export function lireFiltreStatut(valeur: string | undefined): FiltreStatut {
  return valeur && Object.hasOwn(FILTRES_STATUT, valeur) ? (valeur as FiltreStatut) : 'a_traiter';
}

// ─────────────────────────────────────────────────────────── retards et tri

/** Filtre Prisma « en retard » : statut NOUVEAU et rappelAvant < maintenant (même règle que estEnRetard). */
export function whereRetard(maintenant: Date) {
  return { status: 'NOUVEAU' as const, rappelAvant: { lt: maintenant } };
}

/**
 * Complément exact de whereRetard. Écrit en OR explicite : `NOT { … }` en SQL
 * exclurait aussi les demandes NOUVEAU sans échéance (rappelAvant NULL).
 */
export function whereNonRetard(maintenant: Date) {
  return {
    OR: [{ status: { not: 'NOUVEAU' as const } }, { rappelAvant: null }, { rappelAvant: { gte: maintenant } }],
  };
}

/** Tri de la liste : priorité décroissante, plus ancienne d'abord, puis id (ordre total, pagination stable). */
export const TRI_DEMANDES = [{ priorite: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }] as const;

export interface Tranche {
  skip: number;
  take: number;
}

/**
 * Pagination de deux listes mises bout à bout (d'abord les `nbEnTete`
 * demandes en retard, puis les autres) : tranche à lire dans chacune pour la
 * page demandée. Permet de mettre les retards en tête avec deux requêtes,
 * sans charger toute la table.
 */
export function decouperPage(page: number, parPage: number, nbEnTete: number): { enTete: Tranche; reste: Tranche } {
  const debut = Math.max(0, (page - 1) * parPage);
  const takeTete = Math.max(0, Math.min(parPage, nbEnTete - debut));
  return {
    enTete: { skip: Math.min(debut, nbEnTete), take: takeTete },
    reste: { skip: Math.max(0, debut - nbEnTete), take: parPage - takeTete },
  };
}
