/**
 * MODE HORS CONNEXION — file d'attente locale.
 *
 * PÉRIMÈTRE DE LA V1 (volontairement limité et explicite) :
 *  ✓ Le brouillon du rendez-vous en cours est conservé localement dès qu'il est
 *    saisi, et survit à une perte de réseau, à un rechargement ou à la
 *    fermeture de l'application.
 *  ✓ Les mutations effectuées hors connexion sont mises en file d'attente et
 *    rejouées automatiquement au retour du réseau.
 *  ✓ Chaque opération porte un identifiant client unique : rejouer deux fois
 *    la même opération ne crée jamais de doublon.
 *  ✗ La consultation hors connexion d'un dossier jamais ouvert, la synchro des
 *    photos volumineuses et la résolution de conflits multi-appareils NE SONT
 *    PAS couvertes en V1 : l'architecture les rend possibles ensuite.
 *
 * Le stockage utilise localStorage : suffisant pour un brouillon de rendez-vous
 * et une poignée d'opérations, et disponible partout.
 */

export interface OperationEnAttente {
  /** Identifiant généré côté client : garantit l'idempotence côté serveur. */
  clientOpId: string;
  entity: string;
  operation: string;
  payload: Record<string, unknown>;
  creeeLe: string;
  tentatives: number;
  derniereErreur?: string;
}

const CLE_FILE = 'rc.file-attente.v1';
const CLE_BROUILLON = 'rc.brouillon.v1';
export const MAX_TENTATIVES = 5;

function disponible(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function lireFile(): OperationEnAttente[] {
  if (!disponible()) return [];
  try {
    const brut = window.localStorage.getItem(CLE_FILE);
    return brut ? (JSON.parse(brut) as OperationEnAttente[]) : [];
  } catch {
    return [];
  }
}

function ecrireFile(operations: OperationEnAttente[]): void {
  if (!disponible()) return;
  try {
    window.localStorage.setItem(CLE_FILE, JSON.stringify(operations));
  } catch {
    // Quota dépassé : on ne bloque jamais le commercial pour autant.
  }
}

export function identifiantOperation(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function empiler(
  entity: string,
  operation: string,
  payload: Record<string, unknown>,
): OperationEnAttente {
  const item: OperationEnAttente = {
    clientOpId: identifiantOperation(),
    entity,
    operation,
    payload,
    creeeLe: new Date().toISOString(),
    tentatives: 0,
  };
  ecrireFile([...lireFile(), item]);
  return item;
}

export function operationsEnAttente(): OperationEnAttente[] {
  return lireFile();
}

export function retirer(clientOpId: string): void {
  ecrireFile(lireFile().filter((op) => op.clientOpId !== clientOpId));
}

export function marquerEchec(clientOpId: string, erreur: string): void {
  ecrireFile(
    lireFile().map((op) =>
      op.clientOpId === clientOpId
        ? { ...op, tentatives: op.tentatives + 1, derniereErreur: erreur }
        : op,
    ),
  );
}

/** Opérations ayant dépassé le nombre de tentatives : à signaler, jamais à perdre. */
export function operationsBloquees(): OperationEnAttente[] {
  return lireFile().filter((op) => op.tentatives >= MAX_TENTATIVES);
}

/**
 * Rejoue la file d'attente. L'appelant fournit l'envoi réseau ; l'idempotence
 * est assurée par `clientOpId`, que le serveur enregistre dans `SyncOperation`.
 * L'ordre est préservé : on s'arrête au premier échec.
 */
export async function synchroniser(
  envoyer: (operation: OperationEnAttente) => Promise<void>,
): Promise<{ succes: number; echecs: number }> {
  let succes = 0;
  let echecs = 0;

  for (const operation of lireFile()) {
    if (operation.tentatives >= MAX_TENTATIVES) continue;
    try {
      await envoyer(operation);
      retirer(operation.clientOpId);
      succes += 1;
    } catch (erreur) {
      marquerEchec(operation.clientOpId, erreur instanceof Error ? erreur.message : 'Erreur inconnue');
      echecs += 1;
      break;
    }
  }

  return { succes, echecs };
}

// --------------------------- Brouillon de rendez-vous ------------------------

export interface Brouillon {
  opportuniteId: string;
  etape: string;
  valeurs: Record<string, unknown>;
  enregistreLe: string;
}

export function enregistrerBrouillonLocal(brouillon: Omit<Brouillon, 'enregistreLe'>): void {
  if (!disponible()) return;
  try {
    const tous = lireBrouillons();
    tous[brouillon.opportuniteId] = { ...brouillon, enregistreLe: new Date().toISOString() };
    window.localStorage.setItem(CLE_BROUILLON, JSON.stringify(tous));
  } catch {
    // Ignoré : le brouillon local est un confort, jamais la source de vérité.
  }
}

export function lireBrouillons(): Record<string, Brouillon> {
  if (!disponible()) return {};
  try {
    const brut = window.localStorage.getItem(CLE_BROUILLON);
    return brut ? (JSON.parse(brut) as Record<string, Brouillon>) : {};
  } catch {
    return {};
  }
}

export function lireBrouillon(opportuniteId: string): Brouillon | null {
  return lireBrouillons()[opportuniteId] ?? null;
}

export function effacerBrouillon(opportuniteId: string): void {
  if (!disponible()) return;
  try {
    const tous = lireBrouillons();
    delete tous[opportuniteId];
    window.localStorage.setItem(CLE_BROUILLON, JSON.stringify(tous));
  } catch {
    // Ignoré.
  }
}
