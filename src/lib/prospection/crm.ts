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
 * Base de l'URL du QR code : paramètre PROSPECTION_URL_BASE s'il est
 * renseigné, sinon le simulateur public du serveur qui produit l'export.
 */
export function baseUrlQr(parametre: string | null | undefined, origine: string): string {
  const p = parametre?.trim();
  if (p) return p;
  return `${origine.replace(/\/+$/, '')}/eligibilite`;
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
