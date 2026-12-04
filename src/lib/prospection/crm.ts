/**
 * Outils purs du module Prospection du CRM : empreinte d'adresse (liste
 * d'opposition, dédoublonnage), URL du QR code, bilan d'une vague.
 */
import { createHash } from 'node:crypto';

/** Adresse normalisée : minuscules, sans accents ni ponctuation, espaces réduits. */
export function normaliserAdresse(adresse: string): string {
  return adresse
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Empreinte stable d'une adresse : seule trace conservée en cas d'opposition. */
export function cleAdresse(adresse: string): string {
  return createHash('sha256').update(normaliserAdresse(adresse)).digest('hex').slice(0, 40);
}

/** URL imprimée dans le QR code du courrier, ou null si le domaine n'est pas paramétré. */
export function urlQr(base: string | null | undefined, codeZone: string): string | null {
  if (!base) return null;
  const propre = base.replace(/\/+$/, '');
  return `${propre}?z=${encodeURIComponent(codeZone)}`;
}

export interface BilanVague {
  envois: number;
  reponses: number;
  qualifies: number;
  signes: number;
  /** Taux en pour cent, arrondis à 0,01 ; null si aucun envoi */
  tauxReponse: number | null;
  tauxSignature: number | null;
}

const QUALIFIES = new Set(['QUALIFIE', 'SIGNE']);

/**
 * Bilan d'une vague : envois = somme des envois déclarés par rue (à défaut,
 * nombre de maisons cibles) ; chaque demande du simulateur portant un code
 * zone de la vague compte comme une réponse.
 */
export function bilanVague(
  zones: ReadonlyArray<{ codeZone: string; logements: number; envois: number | null }>,
  demandes: ReadonlyArray<{ codeZone: string | null; status: string; /** opportunité liée signée */ signee?: boolean }>,
): BilanVague {
  const codes = new Set(zones.map((z) => z.codeZone));
  const envois = zones.reduce((s, z) => s + (z.envois ?? z.logements), 0);
  const liees = demandes.filter((d) => d.codeZone && codes.has(d.codeZone));
  const reponses = liees.length;
  const qualifies = liees.filter((d) => QUALIFIES.has(d.status) || d.signee).length;
  const signes = liees.filter((d) => d.status === 'SIGNE' || d.signee).length;
  const taux = (n: number) => (envois > 0 ? Math.round((n / envois) * 10000) / 100 : null);
  return { envois, reponses, qualifies, signes, tauxReponse: taux(reponses), tauxSignature: taux(signes) };
}

/**
 * Lignes d'un bilan de vague : ses rues, plus une « rue » virtuelle portant le
 * code QR des adresses affectées directement (canal 2, DVF-<vague>), un
 * courrier par adresse. Une fois la vague distribuée, le nombre d'envois
 * directs est figé (`envoisDirects`) : retirer ou supprimer une adresse
 * ensuite ne change plus le bilan.
 */
export function lignesBilanVague<Z extends { codeZone: string; logements: number; envois: number | null }>(
  zones: ReadonlyArray<Z>,
  directes: { code: string; nombre: number; figees: number | null },
): Array<{ codeZone: string; logements: number; envois: number | null }> {
  const n = directes.figees ?? directes.nombre;
  return [...zones, ...(n > 0 ? [{ codeZone: directes.code, logements: directes.nombre, envois: directes.figees }] : [])];
}

export interface AdresseExport {
  cle: string;
  adresse: string;
  codePostal: string;
  commune: string;
  codeZone: string | null;
  /** Vague de la rue de l'adresse (null si pas de rue ou rue sans vague) */
  vagueRue: string | null;
  /** Vague d'affectation directe (canal 2) */
  vagueDirecte: string | null;
}

/**
 * Adresses à exporter pour la vague `vagueId`, chacune une seule fois (par `cle`) :
 *  - adresses des rues de la vague, SAUF celles déjà affectées directement à
 *    une AUTRE vague : elles partent avec cette autre vague (une maison ne
 *    reçoit jamais deux courriers ; l'affectation directe, antérieure à
 *    l'ajout de la rue, l'emporte) ;
 *  - adresses affectées directement à la vague.
 * Les adresses de la liste d'opposition sont écartées. Code QR : celui de la
 * rue si elle est dans la vague, sinon `codeDirect`.
 */
export function adressesExportVague(
  vagueId: string,
  adresses: Iterable<AdresseExport>,
  opposees: ReadonlySet<string>,
  codeDirect: string,
): { lignes: Array<AdresseExport & { code: string; directe: boolean }>; ecarteesOpposition: number; ecarteesAutreVague: number } {
  const vues = new Map<string, AdresseExport & { code: string; directe: boolean }>();
  let ecarteesOpposition = 0;
  let ecarteesAutreVague = 0;
  const ecartees = new Set<string>();
  for (const a of adresses) {
    if (vues.has(a.cle) || ecartees.has(a.cle)) continue;
    const parRue = a.vagueRue === vagueId;
    const directe = a.vagueDirecte === vagueId;
    if (!parRue && !directe) continue;
    if (parRue && a.vagueDirecte !== null && !directe) {
      ecarteesAutreVague += 1;
      ecartees.add(a.cle);
      continue;
    }
    if (opposees.has(a.cle)) {
      ecarteesOpposition += 1;
      ecartees.add(a.cle);
      continue;
    }
    vues.set(a.cle, { ...a, code: parRue ? a.codeZone! : codeDirect, directe: !parRue });
  }
  const lignes = [...vues.values()].sort(
    (x, y) => x.codePostal.localeCompare(y.codePostal) || x.commune.localeCompare(y.commune, 'fr') || x.adresse.localeCompare(y.adresse, 'fr'),
  );
  return { lignes, ecarteesOpposition, ecarteesAutreVague };
}

/**
 * Base de l'URL du QR code : paramètre PROSPECTION_URL_BASE s'il est
 * renseigné, sinon le simulateur public du serveur qui produit l'export.
 */
export function baseUrlQr(parametre: string | null | undefined, origine: string): string {
  const p = parametre?.trim();
  if (p) return p;
  return `${origine.replace(/\/+$/, '')}/eligibilite`;
}

/**
 * Origine publique de la requête, derrière un proxy : premier élément de
 * x-forwarded-host / x-forwarded-proto, à défaut Host. Les valeurs non
 * conformes (caractères hors nom d'hôte, protocole autre que http/https)
 * sont ignorées.
 */
export function origineDepuisEntetes(get: (nom: string) => string | null | undefined): string {
  const premier = (v: string | null | undefined) => v?.split(',')[0]?.trim().toLowerCase() || null;
  const hoteValide = (v: string | null) => (v && /^[a-z0-9.\-]+(:\d{1,5})?$|^\[[0-9a-f:.]+\](:\d{1,5})?$/.test(v) ? v : null);
  const hote = hoteValide(premier(get('x-forwarded-host'))) ?? hoteValide(premier(get('host'))) ?? 'localhost:3000';
  const protoEntete = premier(get('x-forwarded-proto'));
  const local = hote.startsWith('localhost') || hote.startsWith('127.') || hote.startsWith('[::1]');
  const proto = protoEntete === 'http' || protoEntete === 'https' ? protoEntete : local ? 'http' : 'https';
  return `${proto}://${hote}`;
}

export const MESSAGE_URL_SIMULATEUR_MANQUANTE =
  'Renseignez l’adresse du simulateur dans Administration → Paramètres avant d’imprimer des QR codes.';

/**
 * Base des QR codes IMPRIMÉS (exports d'adresses et de rues, kit partenaire).
 * En production, sans PROSPECTION_URL_BASE, on refuse : un QR code tiré de
 * l'origine de la requête (adresse interne, proxy mal réglé) partirait à
 * l'impression sans possibilité de correction. En développement, repli sur
 * l'origine.
 */
export function baseQrImpression(
  parametre: string | null | undefined,
  origine: string,
  production: boolean,
): { base: string; erreur: null } | { base: null; erreur: string } {
  if (!parametre?.trim() && production) return { base: null, erreur: MESSAGE_URL_SIMULATEUR_MANQUANTE };
  return { base: baseUrlQr(parametre, origine), erreur: null };
}

export type StatutVague = 'BROUILLON' | 'VALIDEE' | 'DISTRIBUEE' | 'CLOTUREE';

const TRANSITIONS_VAGUE: Record<StatutVague, readonly StatutVague[]> = {
  BROUILLON: ['VALIDEE'],
  VALIDEE: ['BROUILLON', 'DISTRIBUEE'],
  DISTRIBUEE: ['CLOTUREE'],
  CLOTUREE: [],
};

/** Statuts atteignables depuis le statut courant d'une vague. */
export function statutsSuivantsVague(statut: StatutVague): readonly StatutVague[] {
  return TRANSITIONS_VAGUE[statut];
}

export function transitionVagueAutorisee(de: StatutVague, vers: StatutVague): boolean {
  return TRANSITIONS_VAGUE[de].includes(vers);
}

/** Une vague reste modifiable (ajout / retrait de rues) tant qu'elle n'est pas distribuée. */
export function vagueModifiable(statut: StatutVague): boolean {
  return statut === 'BROUILLON' || statut === 'VALIDEE';
}

/** Nombre maximal d'adresses proposées par l'aide à la saisie de l'opposition. */
export const MAX_SUGGESTIONS_OPPOSITION = 10;

/**
 * Recherche d'aide de la liste d'opposition : code postal présent dans la
 * saisie (5 chiffres), et motifs normalisés (normaliserAdresse) que
 * l'adresse normalisée doit CONTENIR, à essayer dans l'ordre : la saisie
 * entière, puis la partie située avant le code postal (numéro et voie).
 * Aucun motif de moins de 3 caractères (trop large).
 */
export function requeteSuggestionsOpposition(saisie: string): { codePostal: string | null; motifs: string[] } {
  const n = normaliserAdresse(saisie);
  const cp = /(?:^|\s)(\d{5})(?:\s|$)/.exec(n)?.[1] ?? null;
  const motifs: string[] = [];
  if (n.length >= 3) motifs.push(n);
  if (cp) {
    const avant = n.slice(0, n.indexOf(cp)).trim();
    if (avant.length >= 3 && avant !== n) motifs.push(avant);
  }
  return { codePostal: cp, motifs };
}
