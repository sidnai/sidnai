/**
 * Outils purs des canaux 3 à 7 (apporteurs, prescripteurs) et du parrainage.
 *
 * Principe : c'est le PARTENAIRE qui informe lui-même ses contacts (fiche,
 * affiche, lien). Le foyer fait la démarche via le lien ou le QR code
 * ?p=CODE. Le CRM ne reçoit jamais de fichier de contacts du partenaire.
 */

import type { CanalLead, OpportunityStatus, ProspectStatus, TypePartenaire } from '@prisma/client';

// ------------------------------------------------------------------ codes

/**
 * Alphabet des codes : majuscules et chiffres SANS les caractères qui se
 * confondent à la lecture ou à la dictée (0/O, 1/I/L). 31 symboles.
 */
export const ALPHABET_CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const LONGUEUR_CODE = 6;

/**
 * Code partenaire court et lisible (6 caractères, ~887 millions de
 * combinaisons). L'unicité est vérifiée en base par l'appelant, qui relance
 * le tirage en cas de collision.
 * @param alea source d'aléa dans [0, 1) — injectable pour les tests.
 */
export function genererCodePartenaire(alea: () => number = Math.random, longueur = LONGUEUR_CODE): string {
  let code = '';
  for (let i = 0; i < longueur; i++) {
    const index = Math.min(ALPHABET_CODE.length - 1, Math.floor(alea() * ALPHABET_CODE.length));
    code += ALPHABET_CODE[index];
  }
  return code;
}

/** Tire un code jusqu'à en trouver un libre (au plus `essais` tirages). */
export function genererCodeUnique(
  existe: (code: string) => boolean,
  alea: () => number = Math.random,
  essais = 20,
): string {
  for (let i = 0; i < essais; i++) {
    const code = genererCodePartenaire(alea);
    if (!existe(code)) return code;
  }
  throw new Error('Impossible de générer un code partenaire unique.');
}

/**
 * Code saisi ou lu dans l'URL, normalisé (majuscules, sans espace ni tiret).
 * Renvoie null si la valeur ne peut pas être un code.
 */
export function normaliserCode(brut: string | null | undefined): string | null {
  if (!brut) return null;
  const code = brut.trim().toUpperCase().replace(/[\s-]+/g, '');
  return /^[A-Z0-9]{3,40}$/.test(code) ? code : null;
}

// ------------------------------------------------------------------ canal

/** Toutes les valeurs de l'énumération CanalLead (vérifié par le typage). */
export const CANAUX_LEAD = [
  'COURRIER_DPE',
  'ACHETEURS_DVF',
  'PARTENAIRE',
  'CSE',
  'ASSOCIATION',
  'THERMOGRAPHIE',
  'PRESSE',
  'PARRAINAGE',
  'SITE',
  'AUTRE',
] as const satisfies readonly CanalLead[];

// Garde-fou : échoue à la compilation si l'énumération Prisma gagne une valeur.
type _CanauxComplets = Exclude<CanalLead, (typeof CANAUX_LEAD)[number]> extends never ? true : never;
const _verif: _CanauxComplets = true;
void _verif;

export function estCanalLead(valeur: unknown): valeur is CanalLead {
  return typeof valeur === 'string' && (CANAUX_LEAD as readonly string[]).includes(valeur);
}

/**
 * Canal attribué à une demande venue par le lien d'un partenaire de ce type.
 *
 * COLLECTIVITE → PARTENAIRE : l'énumération CanalLead n'a pas de canal
 * « collectivité » ; une mairie ou une communauté de communes qui relaie
 * l'information est un partenaire apporteur comme un autre pour le pilotage
 * (le type du partenaire reste consultable sur sa fiche).
 */
export function canalDuType(type: TypePartenaire): CanalLead {
  switch (type) {
    case 'CLIENT_PARRAIN':
      return 'PARRAINAGE';
    case 'CSE':
      return 'CSE';
    case 'ASSOCIATION':
      return 'ASSOCIATION';
    case 'PRESSE':
      return 'PRESSE';
    case 'COLLECTIVITE':
      return 'PARTENAIRE';
    default:
      return 'PARTENAIRE';
  }
}

/**
 * Canaux qu'une page PUBLIQUE peut fixer (champ caché `canal`, paramètre ?c=).
 * Liste blanche volontairement courte : une valeur venue du navigateur ne doit
 * jamais permettre de s'attribuer un canal bonifié (PARRAINAGE +4,
 * PARTENAIRE +3) ni de fausser le pilotage. Les autres canaux se déduisent
 * côté serveur (partenaire actif, code zone).
 */
export const CANAUX_FIXABLES_PUBLIC = ['PRESSE', 'THERMOGRAPHIE'] as const satisfies readonly CanalLead[];
export type CanalFixablePublic = (typeof CANAUX_FIXABLES_PUBLIC)[number];

export function canalPublicAutorise(valeur: unknown): CanalFixablePublic | null {
  return typeof valeur === 'string' && (CANAUX_FIXABLES_PUBLIC as readonly string[]).includes(valeur)
    ? (valeur as CanalFixablePublic)
    : null;
}

/**
 * Canal final d'une demande du simulateur :
 * 1. celui du champ caché s'il est dans la liste blanche CANAUX_FIXABLES_PUBLIC
 *    (toute autre valeur est ignorée) ;
 * 2. sinon, d'après le type du partenaire actif trouvé par son code ;
 * 3. sinon COURRIER_DPE si un code zone est présent ;
 * 4. sinon SITE.
 */
export function resoudreCanal(entree: {
  canalChamp?: string | null;
  typePartenaire?: TypePartenaire | null;
  codeZone?: string | null;
}): CanalLead {
  const fixe = canalPublicAutorise(entree.canalChamp);
  if (fixe) return fixe;
  if (entree.typePartenaire) return canalDuType(entree.typePartenaire);
  // Courrier adressé du canal 2 : le QR porte DVF-<id de vague> (voir dvf.ts).
  if (entree.codeZone?.startsWith('DVF-')) return 'ACHETEURS_DVF';
  if (entree.codeZone) return 'COURRIER_DPE';
  return 'SITE';
}

// ------------------------------------------------------------------ liens

/**
 * Lien imprimé sur le kit et dans le QR code. `base` est l'adresse du
 * simulateur (paramètre PROSPECTION_URL_BASE ou origine + /eligibilite).
 */
export function urlPartenaire(base: string, code: string): string {
  const propre = base.trim().replace(/\/+$/, '');
  const separateur = propre.includes('?') ? '&' : '?';
  return `${propre}${separateur}p=${encodeURIComponent(code)}`;
}

// ------------------------------------------------------------------ parrainage

/** Statuts d'opportunité à partir desquels un client est « signé ». */
export const STATUTS_OPPORTUNITE_SIGNES = [
  'SIGNE',
  'DOSSIER_ADMINISTRATIF',
  'VALIDATION_TECHNIQUE',
  'INSTALLATION_PLANIFIEE',
  'INSTALLE',
] as const satisfies readonly OpportunityStatus[];

export function estOpportuniteSignee(statut: OpportunityStatus): boolean {
  return (STATUTS_OPPORTUNITE_SIGNES as readonly string[]).includes(statut);
}

// ------------------------------------------------------------------ statistiques

export interface StatsPartenaire {
  demandes: number;
  qualifiees: number;
  signees: number;
}

const QUALIFIEES: readonly ProspectStatus[] = ['QUALIFIE', 'SIGNE'];

/**
 * Une demande est signée si son statut est SIGNE, OU si elle a été convertie
 * en dossier (opportunityId) dont l'opportunité a atteint un statut signé :
 * après conversion, le suivi se fait sur l'opportunité et le statut de la
 * demande reste souvent « Qualifié ».
 */
export function estDemandeSignee(status: ProspectStatus | string, statutOpportunite?: OpportunityStatus | string | null): boolean {
  return status === 'SIGNE' || (!!statutOpportunite && (STATUTS_OPPORTUNITE_SIGNES as readonly string[]).includes(statutOpportunite));
}

/** Ligne agrégée : nombre de demandes par clé, statut et « opportunité signée ». */
export interface LigneStats<K extends string = string> {
  cle: K | null;
  status: ProspectStatus | string;
  /** L'opportunité liée (opportunityId) est dans STATUTS_OPPORTUNITE_SIGNES. */
  opportuniteSignee?: boolean;
  nombre: number;
}

/**
 * Agrège des lignes (clé, statut, opportunité signée, nombre) en
 * statistiques par clé (partenaire, canal…). « Qualifiées » inclut les
 * signées, comme le bilan des vagues ; « signées » suit estDemandeSignee.
 */
export function agregerStats<K extends string>(lignes: ReadonlyArray<LigneStats<K>>): Map<K, StatsPartenaire> {
  const stats = new Map<K, StatsPartenaire>();
  for (const l of lignes) {
    if (!l.cle) continue;
    const s = stats.get(l.cle) ?? { demandes: 0, qualifiees: 0, signees: 0 };
    const signee = estDemandeSignee(l.status, l.opportuniteSignee ? 'SIGNE' : null);
    s.demandes += l.nombre;
    if (signee || QUALIFIEES.includes(l.status as ProspectStatus)) s.qualifiees += l.nombre;
    if (signee) s.signees += l.nombre;
    stats.set(l.cle, s);
  }
  return stats;
}

/**
 * Statistiques par partenaire depuis des lignes (partenaireId, statut,
 * opportunité signée, nombre) — voir src/lib/server/stats-demandes.ts.
 */
export function statsParPartenaire(
  lignes: ReadonlyArray<{ partenaireId: string | null; status: ProspectStatus | string; opportuniteSignee?: boolean; nombre: number }>,
): Map<string, StatsPartenaire> {
  return agregerStats(lignes.map((l) => ({ cle: l.partenaireId, status: l.status, opportuniteSignee: l.opportuniteSignee, nombre: l.nombre })));
}

// ------------------------------------------------------------------ libellés et kit

export const TYPES_PARTENAIRE = [
  'DISTRIBUTEUR_FIOUL',
  'RAMONEUR',
  'CHAUFFAGISTE',
  'CSE',
  'ASSOCIATION',
  'PRESSE',
  'COLLECTIVITE',
  'CLIENT_PARRAIN',
  'AUTRE',
] as const satisfies readonly TypePartenaire[];

export const LIBELLE_TYPE: Record<TypePartenaire, string> = {
  DISTRIBUTEUR_FIOUL: 'Distributeur de fioul',
  RAMONEUR: 'Ramoneur',
  CHAUFFAGISTE: 'Chauffagiste d’entretien',
  CSE: 'CSE d’entreprise',
  ASSOCIATION: 'Association / aide à domicile',
  PRESSE: 'Presse',
  COLLECTIVITE: 'Collectivité',
  CLIENT_PARRAIN: 'Client parrain',
  AUTRE: 'Autre',
};

export const LIBELLE_CANAL: Record<CanalLead, string> = {
  COURRIER_DPE: 'Courrier DPE',
  ACHETEURS_DVF: 'Acheteurs récents',
  PARTENAIRE: 'Partenaire',
  CSE: 'CSE',
  ASSOCIATION: 'Association',
  THERMOGRAPHIE: 'Thermographie',
  PRESSE: 'Presse',
  PARRAINAGE: 'Parrainage',
  SITE: 'Site',
  AUTRE: 'Autre',
};

export interface TexteKit {
  titre: string;
  sousTitre: string;
  etapes: string[];
  /** Mentions de protection supplémentaires (public fragile notamment). */
  mentions: string[];
  /** Le nom du partenaire peut-il figurer sur le document ? */
  afficherPartenaire: boolean;
}

const ETAPES_COMMUNES = [
  'Scannez le QR code ou saisissez le lien indiqué ci-dessus.',
  'Répondez à quelques questions sur votre logement, votre chauffage et votre foyer (environ 2 minutes). Le revenu fiscal de référence sert uniquement au calcul et n’est pas conservé.',
  'Si vous le souhaitez, laissez votre nom et votre téléphone : un conseiller de Groupe FOURIER vous rappelle. Sans coordonnées, rien n’est enregistré.',
  'Vous restez libre de ne pas donner suite.',
];

/**
 * Textes du kit partenaire selon le type. Volontairement sans aucun montant,
 * sans promesse de gratuité et sans référence à un organisme public.
 */
export function texteKit(type: TypePartenaire): TexteKit {
  const base = { etapes: ETAPES_COMMUNES, mentions: [] as string[], afficherPartenaire: true };
  switch (type) {
    case 'RAMONEUR':
    case 'CHAUFFAGISTE':
      return {
        ...base,
        titre: 'Votre chaudière a plus de 15 ans ?',
        sousTitre: 'Vérifiez si le remplacement par une pompe à chaleur est adapté à votre logement.',
      };
    case 'DISTRIBUTEUR_FIOUL':
      return {
        ...base,
        titre: 'Vous vous chauffez au fioul ?',
        sousTitre: 'Vérifiez si une pompe à chaleur peut remplacer votre chaudière.',
      };
    case 'CSE':
      return {
        ...base,
        titre: 'Information proposée par votre CSE : faites étudier votre projet de pompe à chaleur',
        sousTitre: 'Une vérification en ligne, puis le rappel d’un conseiller si vous le demandez.',
      };
    case 'ASSOCIATION':
      return {
        ...base,
        titre: 'Information : remplacer un ancien chauffage par une pompe à chaleur',
        sousTitre: 'Une démarche à faire vous-même, à votre rythme. Vous pouvez en parler à un proche avant de répondre.',
        mentions: [
          'Aucune signature lors d’un premier rendez-vous ; délai de rétractation de 14 jours.',
          'Vous pouvez vous faire accompagner par la personne de votre choix à chaque étape.',
        ],
      };
    case 'CLIENT_PARRAIN':
      return {
        ...base,
        titre: 'Un proche vous a recommandé Groupe FOURIER',
        sousTitre: 'Vérifiez si une pompe à chaleur est adaptée à votre logement.',
        // Le nom du client parrain n'est pas imprimé : le document peut circuler.
        afficherPartenaire: false,
      };
    case 'COLLECTIVITE':
      // Pas de nom d'organisme public sur un document commercial.
      return {
        ...base,
        titre: 'Remplacer votre chauffage par une pompe à chaleur',
        sousTitre: 'Vérifiez en quelques minutes si votre logement s’y prête.',
        afficherPartenaire: false,
      };
    default:
      return {
        ...base,
        titre: 'Remplacer votre chauffage par une pompe à chaleur',
        sousTitre: 'Vérifiez en quelques minutes si votre logement s’y prête.',
      };
  }
}

/** Valeur de paramètre affichée, ou « à compléter » si vide. */
export function ouACompleter(valeur: string | null | undefined): string {
  const v = valeur?.trim();
  return v ? v : 'à compléter';
}

// ------------------------------------------------------------------ bandeau public

export interface TexteBandeau {
  titre: string;
  detail: string;
}

/**
 * Bandeau affiché sur les pages publiques (/eligibilite, /thermographie)
 * quand le lien porte un code partenaire. Le nom du partenaire n'y figure que
 * si `texteKit(type).afficherPartenaire` est vrai : ni le client parrain (le
 * lien circule) ni une collectivité (pas de nom d'organisme public sur une
 * page commerciale) ne sont nommés.
 */
export function texteBandeau(type: TypePartenaire, nom: string, raison: string): TexteBandeau {
  if (type === 'CLIENT_PARRAIN') {
    return {
      titre: `Sur recommandation d’un client de ${raison}`,
      detail: `Le service et le rappel sont assurés par ${raison}. La personne qui vous a recommandé ne reçoit pas vos coordonnées.`,
    };
  }
  if (!texteKit(type).afficherPartenaire) {
    return {
      titre: 'Information relayée localement',
      detail: `Le service et le rappel sont assurés par ${raison}. L’organisme qui a relayé cette information ne reçoit pas vos coordonnées.`,
    };
  }
  if (!nom.trim()) {
    return { titre: 'Information relayée localement', detail: `Le service et le rappel sont assurés par ${raison}.` };
  }
  return {
    titre: `En partenariat avec ${nom}`,
    detail: `Le service et le rappel sont assurés par ${raison}. ${nom} ne reçoit pas vos coordonnées : seules des statistiques globales (nombre de demandes) lui sont communiquées.`,
  };
}

// ------------------------------------------------------------------ journal

/** Nom neutre d'un client parrain : son nom réel ne sort pas de son périmètre. */
export function nomParrain(code: string): string {
  return `Parrain ${code}`;
}

/** Champs dont la VALEUR n'est jamais journalisée (seul le nom du champ modifié l'est). */
export const CHAMPS_SANS_VALEUR_AU_JOURNAL = ['telephone', 'email', 'contactNom', 'adresse', 'notes'] as const;
/** Champs journalisés avec leur valeur avant / après. */
export const CHAMPS_AVEC_VALEUR_AU_JOURNAL = ['nom', 'type', 'code', 'conventionSigneeLe', 'conditions'] as const;

const egal = (a: unknown, b: unknown) =>
  (a instanceof Date ? a.getTime() : (a ?? null)) === (b instanceof Date ? b.getTime() : (b ?? null));

/**
 * Entrée de journal d'une modification de partenaire : valeurs avant / après
 * des seuls champs non sensibles modifiés, et liste des champs de coordonnées
 * modifiés, sans leurs valeurs.
 */
export function journalModificationPartenaire(
  avant: Record<string, unknown>,
  apres: Record<string, unknown>,
): { before: Record<string, unknown>; after: Record<string, unknown> } {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const c of CHAMPS_AVEC_VALEUR_AU_JOURNAL) {
    if (!(c in apres) || egal(avant[c], apres[c])) continue;
    before[c] = avant[c] ?? null;
    after[c] = apres[c] ?? null;
  }
  const champsModifies = CHAMPS_SANS_VALEUR_AU_JOURNAL.filter((c) => c in apres && !egal(avant[c], apres[c]));
  if (champsModifies.length) after.champsModifies = champsModifies;
  return { before, after };
}

/** Liste des champs de coordonnées renseignés à la création (sans valeurs). */
export function champsRenseignes(d: Record<string, unknown>): { coordonneesRenseignees?: string[] } {
  const l = CHAMPS_SANS_VALEUR_AU_JOURNAL.filter((c) => d[c] !== null && d[c] !== undefined && d[c] !== '');
  return l.length ? { coordonneesRenseignees: [...l] } : {};
}
