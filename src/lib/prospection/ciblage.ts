/**
 * MOTEUR DE CIBLAGE — canal 1 : open data DPE (ADEME) × revenus carroyés
 * (INSEE Filosofi).
 *
 * But : repérer les RUES où se concentrent des maisons chauffées au fioul ou
 * au gaz, mal classées au DPE, situées dans des carreaux de 200 m à revenus
 * modestes et à forte part de propriétaires. Ces rues reçoivent ensuite un
 * courrier ou un boîtage renvoyant vers le simulateur d'éligibilité.
 *
 * Ce moteur NE CONNAÎT PAS le revenu d'un foyer. Filosofi donne un niveau de
 * vie moyen par carreau (≥ 11 ménages en général) : c'est une probabilité de
 * zone, jamais une éligibilité. L'éligibilité Bleu/Jaune se vérifie
 * uniquement sur l'avis d'imposition, après la prise de contact.
 *
 * Fonctions pures : aucune lecture de fichier ni accès réseau.
 */

import { idCarreauDepuisWgs84, lambert93VersWgs84, type LatLon } from './projections';

// ------------------------------------------------------------------ Types

export type Energie = 'FIOUL' | 'GAZ' | 'GPL' | 'CHARBON' | 'ELECTRICITE' | 'BOIS' | 'RESEAU' | 'AUTRE' | 'INCONNUE';
export type Etiquette = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

/** Noms des champs du jeu de données ADEME (data-fair). Surchargeables. */
export interface ChampsDpe {
  id: string;
  date: string;
  etiquette: string;
  typeBatiment: string;
  energie: string;
  adresse: string;
  numeroVoie: string;
  rue: string;
  codePostal: string;
  commune: string;
  codeInsee: string;
  identifiantBan: string;
  x: string;
  y: string;
  geopoint: string;
  surface: string;
  anneeConstruction: string;
}

/**
 * Champs du jeu « DPE Logements existants (depuis juillet 2021) »
 * (identifiant data-fair `dpe03existant`). À contrôler avant chaque campagne
 * avec `telecharger-dpe.mts --verifier` : l'ADEME renomme parfois des champs.
 */
export const CHAMPS_DPE_ADEME: ChampsDpe = {
  id: 'numero_dpe',
  date: 'date_etablissement_dpe',
  etiquette: 'etiquette_dpe',
  typeBatiment: 'type_batiment',
  energie: 'type_energie_principale_chauffage',
  adresse: 'adresse_ban',
  numeroVoie: 'numero_voie_ban',
  rue: 'nom_rue_ban',
  codePostal: 'code_postal_ban',
  commune: 'nom_commune_ban',
  codeInsee: 'code_insee_ban',
  identifiantBan: 'identifiant_ban',
  x: 'coordonnee_cartographique_x_ban',
  y: 'coordonnee_cartographique_y_ban',
  geopoint: '_geopoint',
  surface: 'surface_habitable_logement',
  anneeConstruction: 'annee_construction',
};

export interface Logement {
  idDpe: string;
  dateDpe: string;
  etiquette: Etiquette | null;
  energie: Energie;
  energieBrute: string;
  estMaison: boolean;
  adresse: string;
  rue: string;
  codePostal: string;
  commune: string;
  codeInsee: string;
  /** Clé de dédoublonnage : identifiant BAN, sinon adresse normalisée. */
  cleAdresse: string;
  position: LatLon | null;
  idCarreau: string | null;
  surface: number | null;
  anneeConstruction: number | null;
}

/** Indicateurs d'un carreau Filosofi de 200 m. */
export interface Carreau {
  id: string;
  individus: number;
  menages: number;
  /** Niveau de vie moyen par individu (€/an) = ind_snv / ind. */
  niveauVieMoyen: number | null;
  partMenagesPauvres: number | null;
  partProprietaires: number | null;
  partMaisons: number | null;
  /** true si l'INSEE signale des valeurs estimées (petit carreau). */
  estime: boolean;
}

export interface ParametresCiblage {
  energiesCibles: Energie[];
  etiquettesCibles: Etiquette[];
  /** Poids des composantes du score (somme quelconque, normalisée à 100). */
  poids: { energie: number; etiquette: number; revenus: number; pauvrete: number; proprietaires: number };
  valeurEnergie: Partial<Record<Energie, number>>;
  valeurEtiquette: Partial<Record<Etiquette, number>>;
  /** Exclure les carreaux où la part de propriétaires est inférieure à… */
  partProprietairesMin: number;
  /** Nombre minimal de logements cibles pour qu'une rue soit listée. */
  logementsMinParRue: number;
}

/**
 * Valeurs par défaut : HEURISTIQUES DE DÉPART, pas des règles officielles.
 * Elles se recalibrent avec `bilan-campagne.mts` à partir des taux de retour.
 *  - Énergies : chauffages fossiles remplaçables par une PAC Air/Eau.
 *    L'électrique est exclu par défaut (pas de circuit hydraulique, et un DPE
 *    « électricité » récent peut déjà correspondre à une PAC).
 */
export const PARAMETRES_DEFAUT: ParametresCiblage = {
  energiesCibles: ['FIOUL', 'GAZ', 'GPL', 'CHARBON'],
  etiquettesCibles: ['E', 'F', 'G'],
  poids: { energie: 35, etiquette: 15, revenus: 30, pauvrete: 10, proprietaires: 10 },
  valeurEnergie: { FIOUL: 1, GPL: 0.9, CHARBON: 0.9, GAZ: 0.7 },
  valeurEtiquette: { G: 1, F: 0.85, E: 0.6 },
  partProprietairesMin: 0.3,
  logementsMinParRue: 3,
};

// --------------------------------------------------------- Normalisation

export function sansAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function classerEnergie(brute: string | null | undefined): Energie {
  if (!brute) return 'INCONNUE';
  const s = sansAccents(brute);
  if (s.includes('fioul') || s.includes('fuel')) return 'FIOUL';
  if (s.includes('gpl') || s.includes('propane') || s.includes('butane')) return 'GPL';
  if (s.includes('charbon')) return 'CHARBON';
  if (s.includes('reseau') || s.includes('urbain')) return 'RESEAU';
  if (s.includes('gaz')) return 'GAZ';
  if (s.includes('electri')) return 'ELECTRICITE';
  if (s.includes('bois') || s.includes('granul') || s.includes('pellet') || s.includes('plaquette')) return 'BOIS';
  return 'AUTRE';
}

function texte(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function nombre(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function position(raw: Record<string, unknown>, champs: ChampsDpe): LatLon | null {
  const x = nombre(raw[champs.x]);
  const y = nombre(raw[champs.y]);
  // Lambert 93 métropolitain : x ∈ [0 ; 1 300 000], y ∈ [6 000 000 ; 7 200 000]
  if (x !== null && y !== null && x > 0 && x < 1_300_000 && y > 6_000_000 && y < 7_200_000) {
    return lambert93VersWgs84({ x, y });
  }
  const gp = texte(raw[champs.geopoint]);
  const m = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(gp);
  if (m) return { lat: Number(m[1]), lon: Number(m[2]) };
  return null;
}

export function normaliserDpe(raw: Record<string, unknown>, champs: ChampsDpe = CHAMPS_DPE_ADEME): Logement {
  const etiquetteBrute = texte(raw[champs.etiquette]).toUpperCase();
  const etiquette = /^[A-G]$/.test(etiquetteBrute) ? (etiquetteBrute as Etiquette) : null;
  const energieBrute = texte(raw[champs.energie]);
  const rue = texte(raw[champs.rue]);
  const codeInsee = texte(raw[champs.codeInsee]);
  const adresse = texte(raw[champs.adresse]);
  const idBan = texte(raw[champs.identifiantBan]);
  const pos = position(raw, champs);
  const annee = nombre(raw[champs.anneeConstruction]);
  return {
    idDpe: texte(raw[champs.id]),
    dateDpe: texte(raw[champs.date]),
    etiquette,
    energie: classerEnergie(energieBrute),
    energieBrute,
    estMaison: sansAccents(texte(raw[champs.typeBatiment])) === 'maison',
    adresse,
    rue,
    codePostal: texte(raw[champs.codePostal]),
    commune: texte(raw[champs.commune]),
    codeInsee,
    cleAdresse: idBan || `${codeInsee}|${sansAccents(adresse)}`,
    position: pos,
    idCarreau: pos ? idCarreauDepuisWgs84(pos) : null,
    surface: nombre(raw[champs.surface]),
    anneeConstruction: annee !== null ? Math.trunc(annee) : null,
  };
}

/**
 * Garde, pour chaque adresse, le DPE le plus RÉCENT. Indispensable AVANT le
 * filtrage : une maison passée à la PAC ou rénovée a un DPE récent qui doit
 * masquer son ancien DPE « fioul / G ».
 */
export function dernierDpeParAdresse(logements: Iterable<Logement>): Logement[] {
  const parCle = new Map<string, Logement>();
  for (const l of logements) {
    if (!l.cleAdresse || l.cleAdresse.endsWith('|')) continue;
    const existant = parCle.get(l.cleAdresse);
    if (!existant || l.dateDpe > existant.dateDpe) parCle.set(l.cleAdresse, l);
  }
  return [...parCle.values()];
}

export function estCible(l: Logement, p: ParametresCiblage): boolean {
  return (
    l.estMaison &&
    l.etiquette !== null &&
    p.etiquettesCibles.includes(l.etiquette) &&
    p.energiesCibles.includes(l.energie)
  );
}

// ------------------------------------------------------------- Filosofi

/** Lit une ligne Filosofi carroyée (noms de colonnes insensibles à la casse). */
export function carreauDepuisLigne(ligne: Record<string, string>): Carreau | null {
  const g = (k: string): number | null => {
    const v = ligne[k] ?? ligne[k.toUpperCase()] ?? ligne[k.charAt(0).toUpperCase() + k.slice(1)];
    return nombre(v);
  };
  const id = ligne.idcar_200m ?? ligne.IdINSPIRE ?? ligne.idINSPIRE ?? ligne.Idcar_200m ?? ligne.IDCAR_200M;
  if (!id) return null;
  const ind = g('ind');
  const men = g('men');
  if (ind === null || men === null || men <= 0) return null;
  const snv = g('ind_snv');
  const part = (k: string): number | null => {
    const v = g(k);
    return v === null ? null : Math.min(1, Math.max(0, v / men));
  };
  const estime = (g('i_est_200') ?? g('i_est_cr') ?? 0) === 1;
  return {
    id,
    individus: ind,
    menages: men,
    niveauVieMoyen: snv !== null && ind > 0 ? snv / ind : null,
    partMenagesPauvres: part('men_pauv'),
    partProprietaires: part('men_prop'),
    partMaisons: part('men_mais'),
    estime,
  };
}

// ---------------------------------------------------------------- Score

/** Rang centile (0 = plus petite valeur, 1 = plus grande) dans une population. */
export function rangsCentiles(valeurs: Map<string, number>): Map<string, number> {
  const tries = [...valeurs.entries()].sort((a, b) => a[1] - b[1]);
  const res = new Map<string, number>();
  const n = tries.length;
  tries.forEach(([k], i) => res.set(k, n <= 1 ? 0.5 : i / (n - 1)));
  return res;
}

export interface LogementScore extends Logement {
  score: number;
  carreau: Carreau | null;
}

export interface ContexteRevenus {
  /** Rang centile du niveau de vie moyen, par carreau (0 = le plus modeste). */
  rangNiveauVie: Map<string, number>;
  rangPauvrete: Map<string, number>;
}

export function contexteRevenus(carreaux: Iterable<Carreau>): ContexteRevenus {
  const nv = new Map<string, number>();
  const pv = new Map<string, number>();
  for (const c of carreaux) {
    if (c.niveauVieMoyen !== null) nv.set(c.id, c.niveauVieMoyen);
    if (c.partMenagesPauvres !== null) pv.set(c.id, c.partMenagesPauvres);
  }
  return { rangNiveauVie: rangsCentiles(nv), rangPauvrete: rangsCentiles(pv) };
}

/**
 * Score 0–100 d'un logement cible. Une composante inconnue (carreau absent)
 * vaut 0 : on ne présume jamais un revenu modeste faute de donnée.
 */
export function scorer(
  l: Logement,
  carreau: Carreau | null,
  ctx: ContexteRevenus,
  p: ParametresCiblage,
): number {
  const w = p.poids;
  const total = w.energie + w.etiquette + w.revenus + w.pauvrete + w.proprietaires;
  if (total <= 0) return 0;
  const sEnergie = p.valeurEnergie[l.energie] ?? 0;
  const sEtiquette = l.etiquette ? (p.valeurEtiquette[l.etiquette] ?? 0) : 0;
  const rangNv = carreau ? ctx.rangNiveauVie.get(carreau.id) : undefined;
  const sRevenus = rangNv === undefined ? 0 : 1 - rangNv;
  const sPauvrete = carreau ? (ctx.rangPauvrete.get(carreau.id) ?? 0) : 0;
  const sProp = carreau?.partProprietaires ?? 0;
  const brut =
    w.energie * sEnergie +
    w.etiquette * sEtiquette +
    w.revenus * sRevenus +
    w.pauvrete * sPauvrete +
    w.proprietaires * sProp;
  return Math.round((brut / total) * 1000) / 10;
}

// ------------------------------------------------------------ Agrégation

export interface Zone {
  codeZone: string;
  codeInsee: string;
  commune: string;
  codePostal: string;
  rue: string;
  logements: number;
  fioul: number;
  gaz: number;
  autresFossiles: number;
  etiquetteG: number;
  etiquetteF: number;
  etiquetteE: number;
  scoreMoyen: number;
  /** Somme des scores : potentiel de la rue pour une tournée de boîtage. */
  potentiel: number;
  niveauVieMoyen: number | null;
  partMenagesPauvres: number | null;
  partProprietaires: number | null;
  carreaux: string[];
  carreauxEstimes: number;
}

/** Code court et stable (hash FNV-1a) — sert au suivi des retours par QR code. */
export function codeZone(codeInsee: string, rue: string): string {
  let h = 0x811c9dc5;
  for (const ch of `${codeInsee}|${sansAccents(rue)}`) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `Z${codeInsee}-${h.toString(36).toUpperCase().padStart(7, '0').slice(-6)}`;
}

function moyennePonderee(items: Array<[number | null, number]>): number | null {
  let num = 0;
  let den = 0;
  for (const [v, w] of items) {
    if (v === null) continue;
    num += v * w;
    den += w;
  }
  return den > 0 ? num / den : null;
}

export interface ResultatCiblage {
  logements: LogementScore[];
  zones: Zone[];
  statistiques: {
    dpeLus: number;
    adressesUniques: number;
    logementsCibles: number;
    sansPosition: number;
    sansCarreau: number;
    exclusProprietaires: number;
    zones: number;
  };
}

export function cibler(
  dpeBruts: Iterable<Logement>,
  carreaux: Map<string, Carreau>,
  p: ParametresCiblage = PARAMETRES_DEFAUT,
): ResultatCiblage {
  const tous = [...dpeBruts];
  const uniques = dernierDpeParAdresse(tous);
  const cibles = uniques.filter((l) => estCible(l, p));

  // Population de référence des centiles : les carreaux où vivent les cibles.
  const carreauxConcernes = new Map<string, Carreau>();
  for (const l of cibles) {
    const c = l.idCarreau ? carreaux.get(l.idCarreau) : undefined;
    if (c) carreauxConcernes.set(c.id, c);
  }
  const ctx = contexteRevenus(carreauxConcernes.values());

  let sansPosition = 0;
  let sansCarreau = 0;
  let exclusProprietaires = 0;
  const scores: LogementScore[] = [];
  for (const l of cibles) {
    if (!l.position) sansPosition += 1;
    const c = l.idCarreau ? (carreaux.get(l.idCarreau) ?? null) : null;
    if (!c) sansCarreau += 1;
    if (c && c.partProprietaires !== null && c.partProprietaires < p.partProprietairesMin) {
      exclusProprietaires += 1;
      continue;
    }
    scores.push({ ...l, carreau: c, score: scorer(l, c, ctx, p) });
  }
  scores.sort((a, b) => b.score - a.score);

  const parRue = new Map<string, LogementScore[]>();
  for (const l of scores) {
    if (!l.rue) continue;
    const cle = `${l.codeInsee}|${sansAccents(l.rue)}`;
    const liste = parRue.get(cle);
    if (liste) liste.push(l);
    else parRue.set(cle, [l]);
  }

  const zones: Zone[] = [];
  for (const liste of parRue.values()) {
    if (liste.length < p.logementsMinParRue) continue;
    const premier = liste[0]!;
    const carreauxRue = new Map<string, Carreau>();
    for (const l of liste) if (l.carreau) carreauxRue.set(l.carreau.id, l.carreau);
    const cs = [...carreauxRue.values()];
    const potentiel = liste.reduce((s, l) => s + l.score, 0);
    const compte = (f: (l: LogementScore) => boolean) => liste.filter(f).length;
    zones.push({
      codeZone: codeZone(premier.codeInsee, premier.rue),
      codeInsee: premier.codeInsee,
      commune: premier.commune,
      codePostal: premier.codePostal,
      rue: premier.rue,
      logements: liste.length,
      fioul: compte((l) => l.energie === 'FIOUL'),
      gaz: compte((l) => l.energie === 'GAZ'),
      autresFossiles: compte((l) => l.energie === 'GPL' || l.energie === 'CHARBON'),
      etiquetteG: compte((l) => l.etiquette === 'G'),
      etiquetteF: compte((l) => l.etiquette === 'F'),
      etiquetteE: compte((l) => l.etiquette === 'E'),
      scoreMoyen: Math.round((potentiel / liste.length) * 10) / 10,
      potentiel: Math.round(potentiel * 10) / 10,
      niveauVieMoyen: arrondi(moyennePonderee(cs.map((c) => [c.niveauVieMoyen, c.individus])), 0),
      partMenagesPauvres: arrondi(moyennePonderee(cs.map((c) => [c.partMenagesPauvres, c.menages])), 3),
      partProprietaires: arrondi(moyennePonderee(cs.map((c) => [c.partProprietaires, c.menages])), 3),
      carreaux: cs.map((c) => c.id),
      carreauxEstimes: cs.filter((c) => c.estime).length,
    });
  }
  zones.sort((a, b) => b.potentiel - a.potentiel);

  return {
    logements: scores,
    zones,
    statistiques: {
      dpeLus: tous.length,
      adressesUniques: uniques.length,
      logementsCibles: cibles.length,
      sansPosition,
      sansCarreau,
      exclusProprietaires,
      zones: zones.length,
    },
  };
}

function arrondi(v: number | null, decimales: number): number | null {
  if (v === null) return null;
  const f = 10 ** decimales;
  return Math.round(v * f) / f;
}

// ------------------------------------------------------- Bilan campagne

export interface BilanZone {
  codeZone: string;
  envois: number;
  reponses: number;
  qualifies: number;
  signatures: number;
  tauxReponse: number;
}

/**
 * Taux de retour par zone et par tranche de score : c'est ce qui permet de
 * remplacer les poids heuristiques par des poids mesurés.
 */
export function bilanCampagne(
  zones: Array<Pick<Zone, 'codeZone' | 'scoreMoyen'> & { envois: number }>,
  retours: Array<{ codeZone: string; statut: 'REPONSE' | 'QUALIFIE' | 'SIGNE' }>,
): { parZone: BilanZone[]; parTranche: Array<{ tranche: string; envois: number; reponses: number; signatures: number; tauxReponse: number }> } {
  const parZone = new Map<string, BilanZone>();
  for (const z of zones) {
    parZone.set(z.codeZone, { codeZone: z.codeZone, envois: z.envois, reponses: 0, qualifies: 0, signatures: 0, tauxReponse: 0 });
  }
  for (const r of retours) {
    const b = parZone.get(r.codeZone);
    if (!b) continue;
    b.reponses += 1;
    if (r.statut === 'QUALIFIE' || r.statut === 'SIGNE') b.qualifies += 1;
    if (r.statut === 'SIGNE') b.signatures += 1;
  }
  for (const b of parZone.values()) b.tauxReponse = b.envois > 0 ? b.reponses / b.envois : 0;

  const tranches = new Map<string, { envois: number; reponses: number; signatures: number }>();
  for (const z of zones) {
    const bas = Math.min(90, Math.floor(z.scoreMoyen / 10) * 10);
    const cle = `${bas}-${bas + 10}`;
    const t = tranches.get(cle) ?? { envois: 0, reponses: 0, signatures: 0 };
    const b = parZone.get(z.codeZone)!;
    t.envois += b.envois;
    t.reponses += b.reponses;
    t.signatures += b.signatures;
    tranches.set(cle, t);
  }
  return {
    parZone: [...parZone.values()].sort((a, b) => b.tauxReponse - a.tauxReponse),
    parTranche: [...tranches.entries()]
      .map(([tranche, t]) => ({ tranche, ...t, tauxReponse: t.envois > 0 ? t.reponses / t.envois : 0 }))
      .sort((a, b) => Number(b.tranche.split('-')[0]) - Number(a.tranche.split('-')[0])),
  };
}
