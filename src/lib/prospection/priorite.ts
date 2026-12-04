/**
 * Priorité de rappel des demandes entrantes et échéance « 48 h ouvrées »
 * (fonctions pures, sans dépendance serveur).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POIDS RETENUS — HEURISTIQUES DE DÉPART, À RECALIBRER
 * ─────────────────────────────────────────────────────────────────────────────
 * Règle métier donnée par le dirigeant (ordre, pas valeurs) :
 *   profil Bleu > Jaune > autres ;
 *   fioul > GPL / charbon > gaz > électrique > autres ;
 *   CIBLE > A_ETUDIER ; HORS_CIBLE = 0 ;
 *   parrainage et partenaire légèrement au-dessus (contacts chauds).
 *
 * Les VALEURS ci-dessous ne viennent d'aucune étude : elles traduisent cet
 * ordre en un score additif sur 100. Elles sont à recalibrer sur les taux de
 * signature réels par profil, énergie et canal (bloc « Demandes par canal » du
 * tableau de bord Prospection) dès qu'il y a assez de dossiers.
 *
 *   Profil estimé        BLEU 40 · JAUNE 30 · VIOLET 10 · ROSE 5
 *   Chauffage actuel     fioul 30 · GPL/charbon 25 · gaz 18 · électrique 10 · autres 5
 *   Verdict simulateur   CIBLE 20 · A_ETUDIER 10 · HORS_CIBLE ⇒ score 0
 *   Bonus de canal       PARRAINAGE +4 · PARTENAIRE +3 · autres 0
 *
 * Le bonus de canal est volontairement inférieur au plus petit écart entre
 * deux crans d'un autre critère (5 points) : à profil, énergie et verdict
 * égaux, un parrainage passe devant ; il ne fait jamais passer un foyer devant
 * un foyer mieux placé sur un critère métier. Le score est additif, ce n'est
 * pas un tri lexicographique : un Jaune au fioul peut passer devant un Bleu à
 * l'électricité. Score maximal atteignable : 40 + 30 + 20 + 4 = 94.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { CanalLead } from '@prisma/client';
import type { IncomeProfile } from '@/lib/engines/types';
import { estChauffageFossile, type Verdict } from './eligibilite';

export type { CanalLead };

export const POIDS_PROFIL: Record<IncomeProfile, number> = { BLEU: 40, JAUNE: 30, VIOLET: 10, ROSE: 5 };

export type FamilleChauffage = 'FIOUL' | 'GPL_CHARBON' | 'GAZ' | 'ELECTRIQUE' | 'AUTRE';

export const POIDS_CHAUFFAGE: Record<FamilleChauffage, number> = {
  FIOUL: 30,
  GPL_CHARBON: 25,
  GAZ: 18,
  ELECTRIQUE: 10,
  AUTRE: 5,
};

export const POIDS_VERDICT: Record<Verdict, number> = { CIBLE: 20, A_ETUDIER: 10, HORS_CIBLE: 0 };

export const BONUS_CANAL: Record<CanalLead, number> = {
  PARRAINAGE: 4,
  PARTENAIRE: 3,
  COURRIER_DPE: 0,
  ACHETEURS_DVF: 0,
  CSE: 0,
  ASSOCIATION: 0,
  THERMOGRAPHIE: 0,
  PRESSE: 0,
  SITE: 0,
  AUTRE: 0,
};

export const LIBELLE_CANAL: Record<CanalLead, string> = {
  COURRIER_DPE: 'Courrier DPE',
  ACHETEURS_DVF: 'Acheteurs récents (DVF)',
  PARTENAIRE: 'Partenaire',
  CSE: 'CSE',
  ASSOCIATION: 'Association',
  THERMOGRAPHIE: 'Thermographie',
  PRESSE: 'Presse locale',
  PARRAINAGE: 'Parrainage',
  SITE: 'Site',
  AUTRE: 'Autre',
};

export const CANAUX: readonly CanalLead[] = Object.keys(LIBELLE_CANAL) as CanalLead[];

export function estCanal(v: string | undefined | null): v is CanalLead {
  return !!v && Object.hasOwn(LIBELLE_CANAL, v);
}

/**
 * Ramène un libellé de chauffage libre ou un code (`CHAUDIERE_FIOUL`, « GPL »,
 * « propane », « charbon », « Électrique »…) à sa famille de priorité.
 */
export function familleChauffage(chauffage: string): FamilleChauffage {
  const c = chauffage
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase();
  if (c === 'CHAUDIERE_GPL' || c === 'CHAUDIERE_CHARBON') return 'GPL_CHARBON';
  if (c.includes('FIOUL') || c.includes('FUEL') || c.includes('MAZOUT')) return 'FIOUL';
  if (c.includes('GPL') || c.includes('PROPANE') || c.includes('BUTANE') || c.includes('CHARBON')) return 'GPL_CHARBON';
  if (c.includes('GAZ')) return 'GAZ';
  if (c.includes('ELEC')) return 'ELECTRIQUE';
  return 'AUTRE';
}

export interface EntreePriorite {
  profil: IncomeProfile;
  chauffage: string;
  verdict: Verdict;
  canal: CanalLead;
}

/** Priorité de rappel 0–100 (100 = à rappeler en premier). */
export function calculerPriorite({ profil, chauffage, verdict, canal }: EntreePriorite): number {
  if (verdict === 'HORS_CIBLE') return 0;
  const score =
    (POIDS_PROFIL[profil] ?? 0) +
    POIDS_CHAUFFAGE[familleChauffage(chauffage)] +
    (POIDS_VERDICT[verdict] ?? 0) +
    (BONUS_CANAL[canal] ?? 0);
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Verdict reconstitué depuis les champs conservés d'une demande (le RFR n'est
 * jamais conservé : on part du profil estimé enregistré). Mêmes règles que
 * `evaluerSimulateur` (src/lib/prospection/eligibilite.ts). Le script de
 * recalcul ne s'en sert plus : il utilise le verdict STOCKÉ (recalculerDemande),
 * car le verdict reconstitué sans RFR peut différer de celui donné au foyer.
 */
export function verdictDepuisDemande(p: {
  profilEstime: IncomeProfile;
  proprietaireOccupant: boolean;
  maison: boolean;
  existingHeating: string;
}): Verdict {
  const modeste = p.profilEstime === 'BLEU' || p.profilEstime === 'JAUNE';
  if (!p.proprietaireOccupant || !p.maison || p.existingHeating === 'POMPE_A_CHALEUR' || !modeste) return 'HORS_CIBLE';
  return estChauffageFossile(p.existingHeating) ? 'CIBLE' : 'A_ETUDIER';
}

// ─────────────────────────────────────────────────────────── recalcul

const VERDICTS: readonly string[] = ['CIBLE', 'A_ETUDIER', 'HORS_CIBLE'];

export function estVerdict(v: unknown): v is Verdict {
  return typeof v === 'string' && VERDICTS.includes(v);
}

export interface DemandeARecalculer {
  verdict: string | null;
  profilEstime: IncomeProfile;
  existingHeating: string;
  canal: CanalLead;
  priorite: number;
  rappelAvant: Date | null;
  createdAt: Date;
}

export interface ResultatRecalcul {
  priorite: number;
  rappelAvant: Date;
  /** Faut-il écrire (priorité changée ou échéance calculée) ? */
  modifiee: boolean;
  /** Pas de verdict stocké : la priorité est laissée telle quelle (à signaler). */
  sansVerdict: boolean;
}

/**
 * Recalcul d'une demande existante (script recalculer-priorites.mts).
 * - La priorité n'est recalculée qu'à partir du verdict STOCKÉ à la création :
 *   sans verdict, elle n'est pas touchée (le RFR n'est pas conservé, on ne
 *   reconstitue pas un verdict qui pourrait être faux).
 * - L'échéance de rappel existante n'est jamais déplacée ; une échéance
 *   absente est calculée depuis la date de la demande.
 */
export function recalculerDemande(d: DemandeARecalculer): ResultatRecalcul {
  const sansVerdict = !estVerdict(d.verdict);
  const priorite = sansVerdict
    ? d.priorite
    : calculerPriorite({ profil: d.profilEstime, chauffage: d.existingHeating, verdict: d.verdict as Verdict, canal: d.canal });
  const rappelAvant = d.rappelAvant ?? echeanceRappel(d.createdAt);
  return { priorite, rappelAvant, modifiee: priorite !== d.priorite || !d.rappelAvant, sansVerdict };
}

// ─────────────────────────────────────────────────────────── jours ouvrés
//
// Tous les calculs de calendrier sont faits en heure de Paris (Europe/Paris)
// via Intl, quel que soit le fuseau du serveur (TZ). Les dates calendaires
// sont manipulées en UTC « nu » (Date.UTC) pour éviter tout effet du fuseau
// local ; seule la conversion instant ↔ heure murale de Paris passe par Intl.

export const FUSEAU_PARIS = 'Europe/Paris';

const formatParis = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSEAU_PARIS,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

export interface HeureParis {
  annee: number;
  mois: number; // 1–12
  jour: number;
  heure: number;
  minute: number;
  seconde: number;
  milli: number;
}

/** Heure murale de Paris correspondant à un instant. */
export function heureParis(d: Date): HeureParis {
  const parts: Record<string, number> = {};
  for (const p of formatParis.formatToParts(d)) if (p.type !== 'literal') parts[p.type] = Number(p.value);
  return {
    annee: parts.year!,
    mois: parts.month!,
    jour: parts.day!,
    heure: parts.hour! % 24,
    minute: parts.minute!,
    seconde: parts.second!,
    milli: ((d.getTime() % 1000) + 1000) % 1000,
  };
}

/** Décalage de Paris par rapport à UTC (ms) à un instant donné. */
function decalageParis(t: number): number {
  const h = heureParis(new Date(t));
  return Date.UTC(h.annee, h.mois - 1, h.jour, h.heure, h.minute, h.seconde, h.milli) - t;
}

/**
 * Instant correspondant à une heure murale de Paris. Pendant l'heure sautée
 * du passage à l'heure d'été, l'heure est décalée d'une heure vers l'avant ;
 * pendant l'heure répétée d'octobre, la première occurrence est retenue.
 */
export function dateParis(annee: number, mois: number, jour: number, heure = 0, minute = 0, seconde = 0, milli = 0): Date {
  const mur = Date.UTC(annee, mois - 1, jour, heure, minute, seconde, milli);
  const d1 = decalageParis(mur - 2 * 3600_000);
  const d2 = decalageParis(mur + 2 * 3600_000);
  // Première occurrence si l'heure murale existe avec le décalage d'avant.
  for (const dec of d1 >= d2 ? [d1, d2] : [d2, d1]) {
    const t = mur - dec;
    if (decalageParis(t) === dec) return new Date(t);
  }
  // Heure inexistante (heure d'été) : on prend le décalage d'avant le saut.
  return new Date(mur - d1);
}

/** Pâques (calendrier grégorien), algorithme de Butcher (dit « anonyme »). */
export function paques(annee: number): { mois: number; jour: number } {
  const a = annee % 19;
  const b = Math.floor(annee / 100);
  const c = annee % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31); // 3 = mars, 4 = avril
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return { mois, jour };
}

const cleJour = (annee: number, mois: number, jour: number) => `${annee}-${mois}-${jour}`;
const cacheFeries = new Map<number, Set<string>>();

/** Jour calendaire (UTC nu) décalé de `n` jours. */
function decalerJour(annee: number, mois: number, jour: number, n: number): { annee: number; mois: number; jour: number } {
  const d = new Date(Date.UTC(annee, mois - 1, jour + n));
  return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate() };
}

/**
 * Jours fériés légaux nationaux (Code du travail, art. L3133-1) : 8 fixes et
 * 3 mobiles (lundi de Pâques, Ascension, lundi de Pentecôte). Les jours
 * propres à l'Alsace-Moselle (Vendredi saint, 26 décembre) ne sont pas inclus.
 * Clés « année-mois-jour » du calendrier (sans fuseau).
 */
export function joursFeries(annee: number): Set<string> {
  const deja = cacheFeries.get(annee);
  if (deja) return deja;
  const s = new Set<string>(
    [
      [1, 1],
      [5, 1],
      [5, 8],
      [7, 14],
      [8, 15],
      [11, 1],
      [11, 11],
      [12, 25],
    ].map(([m, j]) => cleJour(annee, m!, j!)),
  );
  const p = paques(annee);
  for (const decalage of [1, 39, 50]) {
    const d = decalerJour(annee, p.mois, p.jour, decalage);
    s.add(cleJour(d.annee, d.mois, d.jour));
  }
  cacheFeries.set(annee, s);
  return s;
}

/** Jour calendaire ouvré : ni samedi, ni dimanche, ni jour férié. */
export function estJourCalendaireOuvre(annee: number, mois: number, jour: number): boolean {
  const js = new Date(Date.UTC(annee, mois - 1, jour)).getUTCDay();
  if (js === 0 || js === 6) return false;
  return !joursFeries(annee).has(cleJour(annee, mois, jour));
}

/** L'instant tombe-t-il un jour ouvré, en heure de Paris ? */
export function estJourOuvre(d: Date): boolean {
  const h = heureParis(d);
  return estJourCalendaireOuvre(h.annee, h.mois, h.jour);
}

/**
 * Échéance de rappel : `depuis` + 48 h ouvrées. Seules comptent les heures des
 * jours ouvrés (24 h par jour ouvré) ; une demande reçue un samedi, un
 * dimanche ou un jour férié commence à courir au jour ouvré suivant à 0 h.
 *
 * Calcul en heure de Paris, quel que soit le fuseau du serveur : l'heure
 * murale de Paris est conservée, y compris lors des changements d'heure.
 */
export function echeanceRappel(depuis: Date): Date {
  const h = heureParis(depuis);
  let jour = { annee: h.annee, mois: h.mois, jour: h.jour };
  let heure = [h.heure, h.minute, h.seconde, h.milli] as const;
  const suivantOuvre = () => {
    do jour = decalerJour(jour.annee, jour.mois, jour.jour, 1);
    while (!estJourCalendaireOuvre(jour.annee, jour.mois, jour.jour));
  };
  if (!estJourCalendaireOuvre(jour.annee, jour.mois, jour.jour)) {
    heure = [0, 0, 0, 0];
    suivantOuvre();
  }
  // 48 h ouvrées = même heure murale, deux jours ouvrés plus tard.
  suivantOuvre();
  suivantOuvre();
  return dateParis(jour.annee, jour.mois, jour.jour, ...heure);
}

/** Une demande est en retard si son échéance est passée et qu'elle n'a pas encore été rappelée. */
export function estEnRetard(p: { status: string; rappelAvant: Date | null }, maintenant: Date = new Date()): boolean {
  return p.status === 'NOUVEAU' && !!p.rappelAvant && p.rappelAvant.getTime() < maintenant.getTime();
}
