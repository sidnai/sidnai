/**
 * Le parcours commercial guidé.
 *
 * Une seule source de vérité pour l'ordre des étapes, leurs libellés et leurs
 * URL : la barre de progression, la navigation « suivant » et le calcul
 * d'avancement en dépendent tous.
 */

export type EtapeCode =
  | 'CLIENT'
  | 'LOGEMENT'
  | 'AIDES'
  | 'DIMENSIONNEMENT'
  | 'SOLUTION'
  | 'PRIX'
  | 'DEVIS'
  | 'SIGNATURE';

export interface Etape {
  code: EtapeCode;
  libelle: string;
  libelleCourt: string;
  segment: string;
}

export const ETAPES: readonly Etape[] = [
  { code: 'CLIENT', libelle: 'Client', libelleCourt: 'Client', segment: 'client' },
  { code: 'LOGEMENT', libelle: 'Logement', libelleCourt: 'Logement', segment: 'logement' },
  { code: 'AIDES', libelle: 'Aides', libelleCourt: 'Aides', segment: 'aides' },
  { code: 'DIMENSIONNEMENT', libelle: 'Dimensionnement', libelleCourt: 'Dimens.', segment: 'dimensionnement' },
  { code: 'SOLUTION', libelle: 'Solution', libelleCourt: 'Solution', segment: 'solution' },
  { code: 'PRIX', libelle: 'Prix', libelleCourt: 'Prix', segment: 'prix' },
  { code: 'DEVIS', libelle: 'Devis', libelleCourt: 'Devis', segment: 'devis' },
  { code: 'SIGNATURE', libelle: 'Signature', libelleCourt: 'Signature', segment: 'signature' },
] as const;

/** Étapes disponibles APRÈS l'accord commercial uniquement. */
export const ETAPES_APRES_VENTE = [
  { libelle: 'Visite technique', segment: 'visite' },
  { libelle: 'Documents', segment: 'documents' },
  { libelle: 'Dossier', segment: 'dossier' },
] as const;

export function cheminEtape(opportuniteId: string, segment: string): string {
  return `/opportunites/${opportuniteId}/${segment}`;
}

export function etapeSuivante(code: EtapeCode): Etape | null {
  const index = ETAPES.findIndex((e) => e.code === code);
  return index >= 0 && index < ETAPES.length - 1 ? (ETAPES[index + 1] ?? null) : null;
}

export function etapePrecedente(code: EtapeCode): Etape | null {
  const index = ETAPES.findIndex((e) => e.code === code);
  return index > 0 ? (ETAPES[index - 1] ?? null) : null;
}

/** Libellés des statuts du pipeline CRM. */
export const STATUTS: Record<string, { libelle: string; badge: string }> = {
  NOUVEAU: { libelle: 'Nouveau', badge: 'badge-neutre' },
  RDV_EN_COURS: { libelle: 'RDV en cours', badge: 'badge-info' },
  SIMULATION_EFFECTUEE: { libelle: 'Simulation effectuée', badge: 'badge-info' },
  DEVIS_GENERE: { libelle: 'Devis généré', badge: 'badge-alerte' },
  DEVIS_ENVOYE: { libelle: 'Devis envoyé', badge: 'badge-alerte' },
  SIGNE: { libelle: 'Signé', badge: 'badge-succes' },
  DOSSIER_ADMINISTRATIF: { libelle: 'Dossier administratif', badge: 'badge-succes' },
  VALIDATION_TECHNIQUE: { libelle: 'Validation technique', badge: 'badge-succes' },
  INSTALLATION_PLANIFIEE: { libelle: 'Installation planifiée', badge: 'badge-succes' },
  INSTALLE: { libelle: 'Installé', badge: 'badge-succes' },
  PERDU: { libelle: 'Perdu', badge: 'badge-danger' },
  ANNULE: { libelle: 'Annulé', badge: 'badge-danger' },
};
