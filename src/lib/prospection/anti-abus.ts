/**
 * Garde-fous du simulateur public /eligibilite (fonctions pures).
 *
 * 1. Doublons : une même personne (téléphone normalisé) qui refait la
 *    simulation dans les 30 jours ne crée pas une deuxième demande. Le foyer
 *    reçoit le même message de succès (on ne révèle pas qu'une demande existe
 *    déjà pour ce numéro) ; l'appelant écrit une note d'audit.
 * 2. Limite de débit des demandes de rappel :
 *    - derrière un proxy de confiance (variable d'environnement
 *      TRUST_PROXY=1, proxy qui ÉCRASE X-Real-IP) : 10 par heure et par IP ;
 *    - sinon, les en-têtes x-real-ip / x-forwarded-for, fournis par le
 *      client, ne sont PAS lus (falsifiables) : 3 par heure et par téléphone
 *      normalisé, plus un plafond global de 300 par heure pour l'instance.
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
export const LIMITE_RAPPELS_TELEPHONE = 3;
export const PLAFOND_GLOBAL_RAPPELS = 300;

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
 * Adresse IP du client. Les premières entrées de x-forwarded-for sont
 * fournies par le client lui-même et donc falsifiables : on retient x-real-ip
 * (posé par le proxy frontal) ou, à défaut, la DERNIÈRE entrée de
 * x-forwarded-for, ajoutée par le proxy de confiance le plus proche du
 * serveur. Renvoie « inconnue » si rien n'est exploitable.
 */
export function ipDepuisEnTetes(xForwardedFor: string | null | undefined, xRealIp?: string | null): string {
  const reelle = xRealIp?.trim();
  if (reelle) return reelle.slice(0, 64);
  const derniere = xForwardedFor?.split(',').map((x) => x.trim()).filter(Boolean).pop();
  return derniere ? derniere.slice(0, 64) : 'inconnue';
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

/** TRUST_PROXY=1 : les en-têtes d'IP sont posés par un proxy de confiance. */
export function proxyDeConfiance(valeur: string | null | undefined): boolean {
  return valeur?.trim() === '1';
}

/**
 * IP du client si, et seulement si, un proxy de confiance la fournit
 * (TRUST_PROXY=1) ; null sinon : les en-têtes venant directement du client
 * sont ignorés.
 */
export function ipClient(xForwardedFor: string | null | undefined, xRealIp: string | null | undefined, confiance: boolean): string | null {
  if (!confiance) return null;
  const ip = ipDepuisEnTetes(xForwardedFor, xRealIp);
  return ip === 'inconnue' ? null : ip;
}

export interface LimiteursRappel {
  ip: Limiteur;
  telephone: Limiteur;
  global: Limiteur;
}

export function creerLimiteursRappel(): LimiteursRappel {
  return {
    ip: creerLimiteur({ max: LIMITE_SOUMISSIONS }),
    telephone: creerLimiteur({ max: LIMITE_RAPPELS_TELEPHONE }),
    global: creerLimiteur({ max: PLAFOND_GLOBAL_RAPPELS, maxCles: 1 }),
  };
}

/**
 * Une demande de rappel est-elle acceptée ? Avec une IP de confiance : limite
 * par IP. Sans : limite par téléphone normalisé ET plafond global ; une
 * demande refusée par l'un ne consomme pas le quota de l'autre.
 */
export function autoriserDemandeRappel(
  l: LimiteursRappel,
  { ip, telephone }: { ip: string | null; telephone: string | null | undefined },
  maintenant = Date.now(),
): boolean {
  if (ip) return l.ip.autoriser(ip, maintenant);
  const tel = normaliserTelephone(telephone) ?? 'inconnu';
  if (l.telephone.compte(tel, maintenant) >= LIMITE_RAPPELS_TELEPHONE) return false;
  if (l.global.compte('*', maintenant) >= PLAFOND_GLOBAL_RAPPELS) return false;
  l.telephone.autoriser(tel, maintenant);
  l.global.autoriser('*', maintenant);
  return true;
}
