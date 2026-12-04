/**
 * Garde-fous du simulateur public /eligibilite (fonctions pures).
 *
 * 1. Doublons : une même personne (téléphone normalisé) qui refait la
 *    simulation dans les 30 jours ne crée pas une deuxième demande. Le foyer
 *    reçoit le même message de succès (on ne révèle pas qu'une demande existe
 *    déjà pour ce numéro) ; l'appelant écrit une note d'audit.
 * 2. Limite de débit par adresse IP : 10 soumissions par heure.
 *
 * ATTENTION : le limiteur garde ses compteurs EN MÉMOIRE. Ils sont propres à
 * chaque instance (processus) du serveur, remis à zéro à chaque redémarrage,
 * et ne sont pas partagés entre plusieurs instances derrière un répartiteur
 * de charge. C'est un frein simple contre les envois en rafale, pas une
 * protection forte.
 */

export const JOURS_DOUBLON = 30;
export const LIMITE_SOUMISSIONS = 10;
export const FENETRE_LIMITE_MS = 60 * 60 * 1000;
export const MESSAGE_TROP_DE_DEMANDES = 'Trop de demandes, réessayez plus tard.';

/**
 * Téléphone ramené à une forme unique : chiffres seuls, indicatif +33 / 0033
 * remplacé par 0. « 06 12 34 56 78 », « 06.12.34.56.78 » et
 * « +33 6 12 34 56 78 » donnent tous « 0612345678 ». Renvoie null si vide.
 */
export function normaliserTelephone(brut: string | null | undefined): string | null {
  if (!brut) return null;
  let t = brut.trim().replace(/[^\d+]/g, '');
  if (t.startsWith('+33')) t = `0${t.slice(3)}`;
  else if (t.startsWith('0033')) t = `0${t.slice(4)}`;
  t = t.replace(/\D/g, '');
  return t.length > 0 ? t : null;
}

/** Début de la fenêtre de détection des doublons. */
export function debutFenetreDoublon(maintenant: Date, jours = JOURS_DOUBLON): Date {
  return new Date(maintenant.getTime() - jours * 24 * 60 * 60 * 1000);
}

/** Une demande antérieure datée de `precedente` rend-elle la nouvelle doublon ? */
export function estDoublonRecent(precedente: Date | null | undefined, maintenant: Date, jours = JOURS_DOUBLON): boolean {
  if (!precedente) return false;
  return precedente.getTime() >= debutFenetreDoublon(maintenant, jours).getTime() && precedente.getTime() <= maintenant.getTime();
}

/**
 * Adresse IP du client depuis l'en-tête x-forwarded-for (première adresse de
 * la liste, ajoutée par le proxy le plus proche du client), à défaut
 * x-real-ip. Renvoie « inconnue » si rien n'est exploitable.
 */
export function ipDepuisEnTetes(xForwardedFor: string | null | undefined, xRealIp?: string | null): string {
  const premiere = xForwardedFor?.split(',')[0]?.trim();
  if (premiere) return premiere.slice(0, 64);
  const reelle = xRealIp?.trim();
  return reelle ? reelle.slice(0, 64) : 'inconnue';
}

export interface Limiteur {
  /** Enregistre une soumission ; renvoie false si la limite est atteinte (la soumission n'est pas comptée). */
  autoriser(cle: string, maintenant?: number): boolean;
  /** Nombre de soumissions comptées dans la fenêtre glissante. */
  compte(cle: string, maintenant?: number): number;
}

/**
 * Limiteur à fenêtre glissante, en mémoire (voir l'avertissement en tête de
 * fichier : propre à chaque instance du serveur).
 */
export function creerLimiteur({
  max = LIMITE_SOUMISSIONS,
  fenetreMs = FENETRE_LIMITE_MS,
  maxCles = 10_000,
}: { max?: number; fenetreMs?: number; maxCles?: number } = {}): Limiteur {
  const horodatages = new Map<string, number[]>();

  const recents = (cle: string, maintenant: number) => {
    const liste = (horodatages.get(cle) ?? []).filter((t) => maintenant - t < fenetreMs);
    if (liste.length > 0) horodatages.set(cle, liste);
    else horodatages.delete(cle);
    return liste;
  };

  return {
    autoriser(cle, maintenant = Date.now()) {
      const liste = recents(cle, maintenant);
      if (liste.length >= max) return false;
      // Mémoire bornée : on oublie la clé la plus ancienne si la table déborde.
      if (!horodatages.has(cle) && horodatages.size >= maxCles) {
        const premiere = horodatages.keys().next().value;
        if (premiere !== undefined) horodatages.delete(premiere);
      }
      liste.push(maintenant);
      horodatages.set(cle, liste);
      return true;
    },
    compte(cle, maintenant = Date.now()) {
      return recents(cle, maintenant).length;
    },
  };
}
