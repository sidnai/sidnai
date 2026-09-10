/**
 * Libellés des catégories de photos et de documents.
 *
 * Volontairement dans un module neutre (ni serveur ni client) : ces listes
 * sont utilisées à la fois par les composants clients et par les pages
 * serveur, et une valeur exportée depuis un module « use client » n'est pas
 * lisible côté serveur.
 */

export interface Categorie {
  valeur: string;
  libelle: string;
}

export const CATEGORIES_PHOTO: readonly Categorie[] = [
  { valeur: 'COMPTEUR_LINKY', libelle: 'Compteur Linky' },
  { valeur: 'TABLEAU_ELECTRIQUE', libelle: 'Tableau électrique' },
  { valeur: 'CHAUFFAGE_EXISTANT', libelle: 'Chauffage existant' },
  { valeur: 'CHAUDIERE_PAC_EXISTANTE', libelle: 'Chaudière / PAC existante' },
  { valeur: 'EMPLACEMENT_GROUPE_EXTERIEUR', libelle: 'Emplacement futur groupe extérieur' },
  { valeur: 'EMPLACEMENT_UNITE_INTERIEURE', libelle: 'Emplacement unité intérieure' },
  { valeur: 'BALLON_EXISTANT', libelle: 'Ballon existant' },
  { valeur: 'RACCORDEMENTS', libelle: 'Raccordements' },
  { valeur: 'FACADE', libelle: 'Façade' },
  { valeur: 'ACCES_CHANTIER', libelle: 'Accès chantier' },
  { valeur: 'AUTRE', libelle: 'Autre' },
] as const;

export const CATEGORIES_DOCUMENT: readonly Categorie[] = [
  { valeur: 'PIECE_IDENTITE', libelle: "Pièce d'identité" },
  { valeur: 'AVIS_IMPOSITION', libelle: "Avis d'imposition" },
  { valeur: 'FICHE_PAIE', libelle: 'Fiche de paie' },
  { valeur: 'JUSTIFICATIF_DOMICILE', libelle: 'Justificatif de domicile' },
  { valeur: 'FACTURE_ENERGIE', libelle: "Facture d'énergie" },
  { valeur: 'DOCUMENT_AIDES', libelle: 'Documents aides' },
  { valeur: 'AUTRE', libelle: 'Autres' },
] as const;

/** Pièces attendues par le back-office pour constituer un dossier d'aides. */
export const DOCUMENTS_ATTENDUS: readonly string[] = [
  'PIECE_IDENTITE',
  'AVIS_IMPOSITION',
  'JUSTIFICATIF_DOMICILE',
  'FACTURE_ENERGIE',
] as const;

export const STATUTS_DOCUMENT = [
  { valeur: 'MANQUANT', libelle: 'Manquant', badge: 'badge-danger' },
  { valeur: 'RECU', libelle: 'Reçu', badge: 'badge-info' },
  { valeur: 'A_VERIFIER', libelle: 'À vérifier', badge: 'badge-alerte' },
  { valeur: 'VALIDE', libelle: 'Validé', badge: 'badge-succes' },
  { valeur: 'REJETE', libelle: 'Rejeté', badge: 'badge-danger' },
] as const;

export const libelleCategorie = (liste: readonly Categorie[], valeur: string): string =>
  liste.find((c) => c.valeur === valeur)?.libelle ?? valeur;
