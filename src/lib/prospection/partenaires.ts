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

/** Canal attribué à une demande venue par le lien d'un partenaire de ce type. */
export function canalDuType(type: TypePartenaire): CanalLead {
  switch (type) {
    case 'CLIENT_PARRAIN':
      return 'PARRAINAGE';
    case 'CSE':
      return 'CSE';
    case 'ASSOCIATION':
      return 'ASSOCIATION';
    default:
      return 'PARTENAIRE';
  }
}

/**
 * Canal final d'une demande du simulateur :
 * 1. celui du champ caché s'il est valide ;
 * 2. sinon, d'après le type du partenaire actif trouvé par son code ;
 * 3. sinon COURRIER_DPE si un code zone est présent ;
 * 4. sinon SITE.
 */
export function resoudreCanal(entree: {
  canalChamp?: string | null;
  typePartenaire?: TypePartenaire | null;
  codeZone?: string | null;
}): CanalLead {
  if (estCanalLead(entree.canalChamp)) return entree.canalChamp;
  if (entree.typePartenaire) return canalDuType(entree.typePartenaire);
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
 * Agrège un groupBy Prospect(partenaireId, status) en statistiques par
 * partenaire. « Qualifiées » inclut les signées, comme le bilan des vagues.
 */
export function statsParPartenaire(
  lignes: ReadonlyArray<{ partenaireId: string | null; status: ProspectStatus; nombre: number }>,
): Map<string, StatsPartenaire> {
  const stats = new Map<string, StatsPartenaire>();
  for (const l of lignes) {
    if (!l.partenaireId) continue;
    const s = stats.get(l.partenaireId) ?? { demandes: 0, qualifiees: 0, signees: 0 };
    s.demandes += l.nombre;
    if (QUALIFIEES.includes(l.status)) s.qualifiees += l.nombre;
    if (l.status === 'SIGNE') s.signees += l.nombre;
    stats.set(l.partenaireId, s);
  }
  return stats;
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
        titre: 'Avantage salarié : faites étudier votre projet de pompe à chaleur',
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
