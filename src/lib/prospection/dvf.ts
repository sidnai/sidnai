/**
 * MOTEUR DU CANAL 2 — « acheteurs récents d'une passoire » :
 * Demandes de valeurs foncières géolocalisées (DVF, Etalab) × DPE (ADEME).
 *
 * But : repérer les maisons VENDUES récemment dont le DPE, établi autour de la
 * vente (il est obligatoire pour vendre), montre un chauffage fossile (fioul,
 * gaz, GPL, charbon) et une étiquette E, F ou G. Le nouvel occupant est en
 * phase d'emménagement : c'est le moment où l'on décide des travaux.
 *
 * Ce moteur ne connaît ni le nom de l'acquéreur ni le prix payé : il ne garde
 * que l'adresse, la date de la vente et le DPE. DVF ne contient d'ailleurs
 * aucun nom de personne physique.
 *
 * RÈGLE DE RAPPROCHEMENT vente ↔ DPE (dans cet ordre) :
 *  1. Adresse identique : numéro (+ indice bis/ter/quater/lettre), voie,
 *     code postal ET commune (`code_commune` DVF = `code_insee_ban` DPE),
 *     normalisés avec `normaliserAdresse` ; le type de voie abrégé de DVF
 *     (FANTOIR : « AV », « RTE », « IMP »…) est développé et les articles
 *     (de, la, du…) sont ignorés. Plusieurs communes partagent souvent un
 *     code postal : sans la commune, « 12 rue de l'Église 23000 » de deux
 *     villages différents se confondaient.
 *     Repli pour les communes nouvelles (code INSEE différent d'une source à
 *     l'autre après une fusion) : mêmes numéro, voie et code postal, codes
 *     commune différents, mais les deux points à moins de 200 m → accepté.
 *     Dans tous les cas, si les deux points sont connus et distants de plus
 *     de 200 m, le rapprochement par adresse est REJETÉ.
 *  2. À défaut : point DVF (centre de la parcelle) à moins de 30 m du point BAN
 *     du DPE ET même numéro (indice compris). Sans numéro des deux côtés, pas
 *     de rapprochement géographique (lieux-dits : trop d'ambiguïté).
 *  Si plusieurs DPE conviennent, le plus proche l'emporte.
 *
 * RÈGLES DE SÉLECTION :
 *  - vente « Vente » d'un local « Maison », datée des N derniers mois
 *    (défaut 24) avant la date de référence ;
 *  - on garde le DPE le PLUS RÉCENT de l'adresse (toutes énergies et
 *    étiquettes) : une maison déjà rénovée ou passée à la PAC après la vente
 *    a un DPE plus récent qui la fait sortir de la cible ;
 *  - ce DPE doit être établi entre 12 mois avant et 3 mois après la vente ;
 *  - cible = énergie fossile + étiquette E/F/G (mêmes listes que le canal 1).
 *
 * Fonctions pures : aucune lecture de fichier ni accès réseau.
 */

import { sansAccents, type Energie, type Etiquette, type Logement } from './ciblage';
import { normaliserAdresse } from './crm';
import type { LatLon } from './projections';

// ------------------------------------------------------------------ Types

/** Une ligne DVF retenue : vente d'une maison. */
export interface VenteDvf {
  idMutation: string;
  /** AAAA-MM-JJ */
  dateMutation: string;
  numero: string;
  suffixe: string;
  voie: string;
  codePostal: string;
  codeCommune: string;
  commune: string;
  departement: string;
  position: LatLon | null;
  /** Valeur foncière en centimes (non exportée : inutile au ciblage). */
  valeurFonciereCentimes: number | null;
}

/** DPE normalisé par le canal 1, complété du numéro dans la voie. */
export interface DpeAdresse extends Logement {
  numero: string;
}

export type ModeRapprochement = 'ADRESSE' | 'GEO';

/** Rapprochement par adresse refusé : autre commune (hors repli 200 m), ou points trop éloignés. */
export type RejetRapprochement = 'COMMUNE' | 'DISTANCE';

/** Distance maximale entre le point DVF et le point BAN d'un rapprochement par adresse (mètres). */
export const DISTANCE_MAX_ADRESSE_M = 200;

export interface Rapprochement {
  dpe: DpeAdresse;
  mode: ModeRapprochement;
  /** Distance vente ↔ DPE en mètres, si les deux points sont connus. */
  distanceM: number | null;
}

export interface AcheteurCible {
  vente: VenteDvf;
  dpe: DpeAdresse;
  mode: ModeRapprochement;
  distanceM: number | null;
  score: number;
}

export interface ParametresAcheteurs {
  /** Ventes des N derniers mois avant la date de référence. */
  moisVente: number;
  /** Fenêtre du DPE autour de la vente. */
  moisDpeAvant: number;
  moisDpeApres: number;
  /** Rayon du rapprochement géographique (mètres). */
  distanceMaxM: number;
  energiesCibles: Energie[];
  etiquettesCibles: Etiquette[];
  poids: { energie: number; etiquette: number; recence: number };
  valeurEnergie: Partial<Record<Energie, number>>;
  valeurEtiquette: Partial<Record<Etiquette, number>>;
}

/**
 * Valeurs par défaut. Énergies, étiquettes et leurs valeurs sont celles du
 * canal 1 (PARAMETRES_DEFAUT de ciblage.ts). Les poids énergie / étiquette
 * gardent le rapport 35 / 15 du canal 1 ; les 50 points que le canal 1 donne
 * aux composantes de zone (revenus, pauvreté, propriétaires), sans objet ici,
 * vont à la récence de la vente. HEURISTIQUE DE DÉPART à recalibrer avec les
 * taux de retour, comme pour le canal 1.
 */
export const PARAMETRES_ACHETEURS: ParametresAcheteurs = {
  moisVente: 24,
  moisDpeAvant: 12,
  moisDpeApres: 3,
  distanceMaxM: 30,
  energiesCibles: ['FIOUL', 'GAZ', 'GPL', 'CHARBON'],
  etiquettesCibles: ['E', 'F', 'G'],
  poids: { energie: 35, etiquette: 15, recence: 50 },
  valeurEnergie: { FIOUL: 1, GPL: 0.9, CHARBON: 0.9, GAZ: 0.7 },
  valeurEtiquette: { G: 1, F: 0.85, E: 0.6 },
};

/** Noms des colonnes du fichier DVF géolocalisé d'Etalab (contrôlés sur le fichier 2025). */
export const COLONNES_DVF = {
  idMutation: 'id_mutation',
  date: 'date_mutation',
  nature: 'nature_mutation',
  valeur: 'valeur_fonciere',
  numero: 'adresse_numero',
  suffixe: 'adresse_suffixe',
  voie: 'adresse_nom_voie',
  codePostal: 'code_postal',
  codeCommune: 'code_commune',
  commune: 'nom_commune',
  departement: 'code_departement',
  typeLocal: 'type_local',
  longitude: 'longitude',
  latitude: 'latitude',
} as const;

// ------------------------------------------------------------- Dates

const RE_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/** Ajoute (ou retire) n mois à une date AAAA-MM-JJ, jour borné à la fin du mois. */
export function ajouterMois(date: string, n: number): string {
  const m = RE_DATE.exec(date);
  if (!m) return '';
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + n;
  const annee = Math.floor(total / 12);
  const mois = total - annee * 12;
  const dernier = new Date(Date.UTC(annee, mois + 1, 0)).getUTCDate();
  const jour = Math.min(Number(m[3]), dernier);
  return `${String(annee).padStart(4, '0')}-${String(mois + 1).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}

function jours(date: string): number | null {
  const m = RE_DATE.exec(date);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000;
}

/** Vente datée de la fenêtre ]reference − N mois ; reference]. */
export function venteDansFenetre(dateVente: string, reference: string, moisVente: number): boolean {
  const d = dateVente.slice(0, 10);
  if (!RE_DATE.test(d) || !RE_DATE.test(reference)) return false;
  return d > ajouterMois(reference, -moisVente) && d <= reference.slice(0, 10);
}

/** DPE établi entre `avant` mois avant et `apres` mois après la vente (bornes incluses). */
export function dpeDansFenetre(dateDpe: string, dateVente: string, avant: number, apres: number): boolean {
  const d = dateDpe.slice(0, 10);
  if (!RE_DATE.test(d) || !RE_DATE.test(dateVente)) return false;
  return d >= ajouterMois(dateVente, -avant) && d <= ajouterMois(dateVente, apres);
}

/** Années civiles couvertes par la fenêtre des ventes (fichiers DVF à télécharger). */
export function anneesFenetre(reference: string, moisVente: number): number[] {
  const debut = Number(ajouterMois(reference, -moisVente).slice(0, 4));
  const fin = Number(reference.slice(0, 4));
  const res: number[] = [];
  for (let a = debut; a <= fin; a += 1) res.push(a);
  return res;
}

// ---------------------------------------------------- Normalisation DVF

function texte(v: unknown): string {
  return v === null || v === undefined ? '' : String(v).trim();
}

function nombre(v: unknown): number | null {
  const s = texte(v).replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Ligne brute du CSV DVF → vente de maison, ou null si la ligne n'est pas une
 * « Vente » d'un local « Maison » (dépendances, terrains, appartements,
 * échanges, VEFA, adjudications… sont écartés).
 */
export function normaliserVente(raw: Record<string, string | undefined>): VenteDvf | null {
  const c = COLONNES_DVF;
  if (texte(raw[c.nature]) !== 'Vente') return null;
  if (sansAccents(texte(raw[c.typeLocal])) !== 'maison') return null;
  const date = texte(raw[c.date]).slice(0, 10);
  if (!RE_DATE.test(date)) return null;
  const lat = nombre(raw[c.latitude]);
  const lon = nombre(raw[c.longitude]);
  const valeur = nombre(raw[c.valeur]);
  return {
    idMutation: texte(raw[c.idMutation]),
    dateMutation: date,
    numero: texte(raw[c.numero]),
    suffixe: texte(raw[c.suffixe]),
    voie: texte(raw[c.voie]),
    codePostal: texte(raw[c.codePostal]).padStart(5, '0'),
    codeCommune: texte(raw[c.codeCommune]),
    commune: texte(raw[c.commune]),
    departement: texte(raw[c.departement]),
    position:
      lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0)
        ? { lat, lon }
        : null,
    valeurFonciereCentimes: valeur === null ? null : Math.round(valeur * 100),
  };
}

/** Indices de répétition : B/BIS → b, T/TER → t, Q/QUATER → q ; une lettre reste elle-même. */
const INDICES: Record<string, string> = { b: 'b', bis: 'b', t: 't', ter: 't', q: 'q', quater: 'q', quinquies: 'c' };

/**
 * Numéro normalisé « 12 », « 12b » (bis), « 12t » (ter), « 12a »…
 * Accepte le numéro seul (« 1bis », « 1 Bis ») ou séparé de son indice (DVF).
 */
export function normaliserNumero(numero: string, suffixe = ''): string {
  const s = normaliserAdresse(`${numero} ${suffixe}`).replace(/\s+/g, '');
  const m = /^0*(\d+)([a-z]*)$/.exec(s);
  if (!m) return '';
  const base = m[1]!;
  const ind = m[2] ?? '';
  if (!ind) return base;
  return `${base}${INDICES[ind] ?? (ind.length === 1 ? ind : '')}`;
}

/**
 * Types de voie abrégés du fichier FANTOIR (DGFiP), tels qu'ils figurent dans
 * DVF, développés pour être comparables aux libellés BAN des DPE.
 */
export const TYPES_VOIE: Record<string, string> = {
  all: 'allee',
  av: 'avenue',
  bd: 'boulevard',
  car: 'carrefour',
  che: 'chemin',
  chem: 'chemin',
  chs: 'chaussee',
  chv: 'chemin vicinal',
  cr: 'chemin rural',
  crs: 'cours',
  dom: 'domaine',
  esp: 'esplanade',
  fg: 'faubourg',
  gr: 'grande rue',
  ham: 'hameau',
  imp: 'impasse',
  ld: 'lieu dit',
  lot: 'lotissement',
  mte: 'montee',
  pas: 'passage',
  pl: 'place',
  pln: 'plaine',
  plt: 'plateau',
  prom: 'promenade',
  prv: 'parvis',
  pt: 'pont',
  pte: 'porte',
  qua: 'quartier',
  res: 'residence',
  rle: 'ruelle',
  rpt: 'rond point',
  rte: 'route',
  sen: 'sentier',
  sq: 'square',
  tra: 'traverse',
  tsse: 'terrasse',
  ven: 'venelle',
  vla: 'villa',
};

/** Abréviations courantes du FANTOIR à l'intérieur du nom de voie. */
const MOTS: Record<string, string> = {
  st: 'saint',
  ste: 'sainte',
  sts: 'saints',
  dr: 'docteur',
  gal: 'general',
  gen: 'general',
  mal: 'marechal',
  pdt: 'president',
  pr: 'professeur',
  cdt: 'commandant',
  lt: 'lieutenant',
  cpt: 'capitaine',
  ndame: 'notre dame',
};

/** Articles et prépositions ignorés dans la comparaison des voies. */
const VIDES = new Set(['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'a', 'au', 'aux', 'et', 'en']);

/** Voie normalisée : minuscules sans accents, type de voie développé, sans articles. */
export function normaliserVoie(voie: string): string {
  const mots = normaliserAdresse(voie).split(' ').filter(Boolean);
  if (mots.length === 0) return '';
  const developpes: string[] = [];
  mots.forEach((m, i) => {
    const t = i === 0 && mots.length > 1 ? TYPES_VOIE[m] : undefined;
    developpes.push(...(t ?? MOTS[m] ?? m).split(' '));
  });
  return developpes.filter((m) => !VIDES.has(m)).join(' ');
}

/**
 * Clé de rapprochement « numéro|voie|code postal », complétée de « |commune »
 * si `codeCommune` est fourni (même vide), ou null s'il manque un élément.
 */
export function cleRapprochement(numero: string, voie: string, codePostal: string, codeCommune?: string): string | null {
  const v = normaliserVoie(voie);
  const cp = codePostal.trim();
  if (!numero || !v || !/^\d{5}$/.test(cp)) return null;
  const base = `${numero}|${v}|${cp}`;
  return codeCommune === undefined ? base : `${base}|${codeCommune.trim().toUpperCase()}`;
}

/**
 * Complète un DPE normalisé (normaliserDpe) de son numéro dans la voie :
 * champ BAN `numero_voie_ban`, à défaut le début de `adresse_ban`.
 */
export function avecNumero(l: Logement, numeroBrut: unknown): DpeAdresse {
  let numero = normaliserNumero(texte(numeroBrut));
  if (!numero) {
    const m = /^\s*(\d+)\s*(bis|ter|quater|[a-z])?\b/i.exec(l.adresse);
    if (m) numero = normaliserNumero(m[1]!, m[2] ?? '');
  }
  return { ...l, numero };
}

// --------------------------------------------------------- Géographie

/** Distance en mètres (formule de haversine, rayon terrestre moyen 6 371 km). */
export function distanceMetres(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Maille de l'index spatial : 0,001° (≈ 111 m en latitude, moins en longitude). */
const MAILLE = 1000;
const cellule = (p: LatLon, dLat = 0, dLon = 0) => `${Math.floor(p.lat * MAILLE) + dLat}:${Math.floor(p.lon * MAILLE) + dLon}`;

// ------------------------------------------------------------- Index DPE

export interface IndexDpe {
  /** Clé numéro|voie|code postal|commune → DPE le plus récent. */
  parCle: Map<string, DpeAdresse>;
  /** Clé numéro|voie|code postal (sans commune) → DPE de toutes les communes du code postal. */
  parCleCp: Map<string, DpeAdresse[]>;
  parCellule: Map<string, DpeAdresse[]>;
  /** DPE uniques indexés (après « plus récent par adresse »). */
  taille: number;
}

/** Clé de rapprochement d'un DPE (numéro, rue, code postal et code INSEE BAN). */
export function cleDpe(d: DpeAdresse): string | null {
  return cleRapprochement(d.numero, d.rue, d.codePostal, d.codeInsee);
}

/**
 * Index des DPE de maisons : un seul DPE par adresse, le plus récent. Les
 * DPE reçus doivent DÉJÀ être dédoublonnés par identifiant BAN
 * (`dernierDpeParAdresse`) ; on dédoublonne ici en plus sur la clé
 * numéro|voie|code postal|commune, qui peut regrouper deux identifiants BAN.
 */
export function indexerDpe(dpes: Iterable<DpeAdresse>): IndexDpe {
  const parCle = new Map<string, DpeAdresse>();
  const sansCle: DpeAdresse[] = [];
  for (const d of dpes) {
    if (!d.estMaison) continue;
    const cle = cleDpe(d);
    if (!cle) {
      sansCle.push(d);
      continue;
    }
    const existant = parCle.get(cle);
    if (!existant || d.dateDpe > existant.dateDpe) parCle.set(cle, d);
  }
  const parCleCp = new Map<string, DpeAdresse[]>();
  for (const d of parCle.values()) {
    const k = cleRapprochement(d.numero, d.rue, d.codePostal)!;
    const l = parCleCp.get(k);
    if (l) l.push(d);
    else parCleCp.set(k, [d]);
  }
  const parCellule = new Map<string, DpeAdresse[]>();
  for (const d of [...parCle.values(), ...sansCle]) {
    if (!d.position || !d.numero) continue;
    const c = cellule(d.position);
    const l = parCellule.get(c);
    if (l) l.push(d);
    else parCellule.set(c, [d]);
  }
  return { parCle, parCleCp, parCellule, taille: parCle.size + sansCle.length };
}

/** DPE de l'adresse d'une vente, selon la règle documentée en tête de fichier. */
export function rapprocher(v: VenteDvf, index: IndexDpe, distanceMaxM = PARAMETRES_ACHETEURS.distanceMaxM): Rapprochement | null {
  return rapprocherDetail(v, index, distanceMaxM).rapprochement;
}

/**
 * Comme `rapprocher`, avec le motif du refus éventuel d'un rapprochement par
 * adresse (un DPE de même numéro, voie et code postal existait mais a été
 * écarté : autre commune hors repli de 200 m, ou points à plus de 200 m).
 * Un refus n'empêche pas le repli géographique (30 m, même numéro).
 */
export function rapprocherDetail(
  v: VenteDvf,
  index: IndexDpe,
  distanceMaxM = PARAMETRES_ACHETEURS.distanceMaxM,
): { rapprochement: Rapprochement | null; rejet: RejetRapprochement | null } {
  const numero = normaliserNumero(v.numero, v.suffixe);
  const cle = cleRapprochement(numero, v.voie, v.codePostal);
  const commune = v.codeCommune.trim().toUpperCase();
  let rejet: RejetRapprochement | null = null;
  if (cle) {
    let meilleur: { r: Rapprochement; memeCommune: boolean } | null = null;
    for (const d of index.parCleCp.get(cle) ?? []) {
      const distanceM = v.position && d.position ? distanceMetres(v.position, d.position) : null;
      const memeCommune = !!commune && d.codeInsee.trim().toUpperCase() === commune;
      if (distanceM !== null && distanceM > DISTANCE_MAX_ADRESSE_M) {
        if (memeCommune || rejet === null) rejet = memeCommune ? 'DISTANCE' : 'COMMUNE';
        continue;
      }
      // Autre commune : accepté seulement si la proximité est vérifiée (communes nouvelles).
      if (!memeCommune && distanceM === null) {
        rejet ??= 'COMMUNE';
        continue;
      }
      const mieux =
        !meilleur ||
        (memeCommune && !meilleur.memeCommune) ||
        (memeCommune === meilleur.memeCommune && (distanceM ?? Infinity) < (meilleur.r.distanceM ?? Infinity));
      if (mieux) meilleur = { r: { dpe: d, mode: 'ADRESSE', distanceM }, memeCommune };
    }
    if (meilleur) return { rapprochement: meilleur.r, rejet: null };
  }
  if (!numero || !v.position) return { rapprochement: null, rejet };
  let meilleur: Rapprochement | null = null;
  for (let dLat = -1; dLat <= 1; dLat += 1) {
    for (let dLon = -1; dLon <= 1; dLon += 1) {
      for (const d of index.parCellule.get(cellule(v.position, dLat, dLon)) ?? []) {
        if (d.numero !== numero || !d.position) continue;
        const dist = distanceMetres(v.position, d.position);
        if (dist > distanceMaxM) continue;
        if (!meilleur || dist < meilleur.distanceM!) meilleur = { dpe: d, mode: 'GEO', distanceM: dist };
      }
    }
  }
  return { rapprochement: meilleur, rejet };
}

// ---------------------------------------------------------------- Score

export function estDpeCible(d: Pick<Logement, 'estMaison' | 'energie' | 'etiquette'>, p: ParametresAcheteurs = PARAMETRES_ACHETEURS): boolean {
  return d.estMaison && d.etiquette !== null && p.etiquettesCibles.includes(d.etiquette) && p.energiesCibles.includes(d.energie);
}

/** 1 pour une vente du jour de référence, 0 à N mois ou au-delà ; 0 si une date manque. */
export function recenceVente(dateVente: string, reference: string, moisVente: number): number {
  const v = jours(dateVente);
  const r = jours(reference);
  const fin = jours(ajouterMois(reference, -moisVente));
  if (v === null || r === null || fin === null || r <= fin) return 0;
  return Math.max(0, Math.min(1, (v - fin) / (r - fin)));
}

/**
 * Score 0–100 : énergie et étiquette comme au canal 1, plus la récence de la
 * vente. Une donnée manquante vaut 0.
 */
export function scorerAcheteur(
  dpe: Pick<Logement, 'energie' | 'etiquette'>,
  dateVente: string,
  reference: string,
  p: ParametresAcheteurs = PARAMETRES_ACHETEURS,
): number {
  const w = p.poids;
  const total = w.energie + w.etiquette + w.recence;
  if (total <= 0) return 0;
  const sEnergie = p.valeurEnergie[dpe.energie] ?? 0;
  const sEtiquette = dpe.etiquette ? (p.valeurEtiquette[dpe.etiquette] ?? 0) : 0;
  const sRecence = recenceVente(dateVente, reference, p.moisVente);
  return Math.round(((w.energie * sEnergie + w.etiquette * sEtiquette + w.recence * sRecence) / total) * 1000) / 10;
}

// ----------------------------------------------------------- Sélection

export interface StatistiquesAcheteurs {
  /** Lignes « Vente » × « Maison » lues (une mutation peut porter plusieurs maisons). */
  ventesMaisons: number;
  /** Adresses distinctes vendues dans la fenêtre (vente la plus récente gardée). */
  ventesFenetre: number;
  rapprocheesAdresse: number;
  rapprocheesGeo: number;
  /** Rapprochements par adresse refusés (autre commune hors repli 200 m), avant repli géographique. */
  rejeteesCommune: number;
  /** Rapprochements par adresse refusés (points à plus de 200 m), avant repli géographique. */
  rejeteesDistance: number;
  /** Ventes dont le DPE le plus récent tombe dans la fenêtre autour de la vente. */
  dpeDansFenetre: number;
  cibles: number;
}

export function statistiquesVides(): StatistiquesAcheteurs {
  return { ventesMaisons: 0, ventesFenetre: 0, rapprocheesAdresse: 0, rapprocheesGeo: 0, rejeteesCommune: 0, rejeteesDistance: 0, dpeDansFenetre: 0, cibles: 0 };
}

function cleVente(v: VenteDvf): string {
  const numero = normaliserNumero(v.numero, v.suffixe);
  return (
    cleRapprochement(numero, v.voie, v.codePostal, v.codeCommune) ??
    `${v.codeCommune}|${numero}|${normaliserVoie(v.voie)}|${v.position ? cellule(v.position) : v.idMutation}`
  );
}

/**
 * Chaîne complète : ventes de maisons (déjà normalisées) × index DPE →
 * acheteurs cibles triés par score décroissant. Une même maison n'apparaît
 * qu'une fois (vente la plus récente, puis DPE unique par adresse BAN).
 */
export function ciblerAcheteurs(
  ventes: Iterable<VenteDvf>,
  index: IndexDpe,
  reference: string,
  p: ParametresAcheteurs = PARAMETRES_ACHETEURS,
): { cibles: AcheteurCible[]; statistiques: StatistiquesAcheteurs } {
  const s = statistiquesVides();
  const dernieres = new Map<string, VenteDvf>();
  for (const v of ventes) {
    s.ventesMaisons += 1;
    if (!venteDansFenetre(v.dateMutation, reference, p.moisVente)) continue;
    const k = cleVente(v);
    const e = dernieres.get(k);
    if (!e || v.dateMutation > e.dateMutation) dernieres.set(k, v);
  }
  s.ventesFenetre = dernieres.size;

  const parDpe = new Map<string, AcheteurCible>();
  for (const v of dernieres.values()) {
    const { rapprochement: r, rejet } = rapprocherDetail(v, index, p.distanceMaxM);
    if (rejet === 'COMMUNE') s.rejeteesCommune += 1;
    if (rejet === 'DISTANCE') s.rejeteesDistance += 1;
    if (!r) continue;
    if (r.mode === 'ADRESSE') s.rapprocheesAdresse += 1;
    else s.rapprocheesGeo += 1;
    if (!dpeDansFenetre(r.dpe.dateDpe, v.dateMutation, p.moisDpeAvant, p.moisDpeApres)) continue;
    s.dpeDansFenetre += 1;
    if (!estDpeCible(r.dpe, p)) continue;
    const c: AcheteurCible = { vente: v, dpe: r.dpe, mode: r.mode, distanceM: r.distanceM, score: scorerAcheteur(r.dpe, v.dateMutation, reference, p) };
    const e = parDpe.get(r.dpe.cleAdresse);
    if (!e || v.dateMutation > e.vente.dateMutation) parDpe.set(r.dpe.cleAdresse, c);
  }
  const cibles = [...parDpe.values()].sort((a, b) => b.score - a.score || (a.vente.dateMutation < b.vente.dateMutation ? 1 : -1));
  s.cibles = cibles.length;
  return { cibles, statistiques: s };
}

// --------------------------------------------------------------- QR code

/**
 * Code imprimé dans le QR code d'une vague du canal 2 (paramètre ?z= du
 * simulateur) : permet de relier une demande à la vague de courrier adressé.
 */
export function codeQrAcheteurs(vagueId: string): string {
  return `DVF-${vagueId}`.slice(0, 40);
}

export function estCodeAcheteurs(code: string | null | undefined): boolean {
  return !!code && code.startsWith('DVF-');
}
