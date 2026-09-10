/** Palette et styles partagés par tous les documents PDF. */

import { StyleSheet } from '@react-pdf/renderer';
import { formatCents, formatCentsCompact, type Cents } from '@/lib/money';

/** Couleurs reprises du logo Rapide Chauffage. */
export const COULEURS = {
  encre: '#131634',
  encreClair: '#3f4680',
  gris: '#6f76a6',
  grisTresClair: '#e2e4f0',
  fond: '#f3f4fa',
  flamme: '#e73e1e',
  flammeClair: '#fef4f1',
  marine: '#525aa1',
  marineClair: '#f0f1f8',
  menthe: '#068863',
  mentheClair: '#ecfbf6',
  ambre: '#c27503',
  ambreClair: '#fff9ee',
  blanc: '#ffffff',
} as const;

export const styles = StyleSheet.create({
  page: {
    paddingTop: 32,
    paddingBottom: 48,
    paddingHorizontal: 36,
    fontSize: 9.5,
    color: COULEURS.encre,
    fontFamily: 'Helvetica',
    lineHeight: 1.45,
  },
  h1: { fontSize: 20, fontFamily: 'Helvetica-Bold', color: COULEURS.encre, lineHeight: 1.25 },
  h2: { fontSize: 13, fontFamily: 'Helvetica-Bold', color: COULEURS.encre, marginBottom: 8, lineHeight: 1.3 },
  h3: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: COULEURS.encreClair, marginBottom: 4, lineHeight: 1.3 },
  petit: { fontSize: 7.5, color: COULEURS.gris, lineHeight: 1.5 },
  gras: { fontFamily: 'Helvetica-Bold' },
  ligne: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  carte: {
    borderWidth: 1,
    borderColor: COULEURS.grisTresClair,
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
  },
  separateur: { height: 1, backgroundColor: COULEURS.grisTresClair, marginVertical: 8 },
  tableauEntete: {
    flexDirection: 'row',
    backgroundColor: COULEURS.fond,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  tableauLigne: {
    flexDirection: 'row',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: COULEURS.grisTresClair,
  },
  piedDePage: {
    position: 'absolute',
    bottom: 20,
    left: 36,
    right: 36,
    fontSize: 7,
    color: COULEURS.gris,
    textAlign: 'center',
    borderTopWidth: 1,
    borderTopColor: COULEURS.grisTresClair,
    paddingTop: 6,
  },
});

export const dateFr = (date: Date | string): string =>
  new Date(date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

export const dateCourteFr = (date: Date | string): string =>
  new Date(date).toLocaleDateString('fr-FR');


/**
 * Les polices standard du PDF (Helvetica) ne possèdent pas de glyphe pour
 * l'espace fine insécable (U+202F) que produit le formatage monétaire
 * français, ni pour l'espace insécable (U+00A0). Sans remplacement, le moteur
 * de rendu mesure mal la ligne et les montants se chevauchent.
 *
 * On normalise donc en espace ordinaire pour les documents PDF uniquement :
 * l'interface web, elle, conserve la typographie correcte.
 */
export function normaliserEspaces(texte: string): string {
  return texte.replace(/[\u202f\u00a0\u2009]/g, ' ');
}

/** Montant formaté, sûr pour le rendu PDF. */
export const euro = (cents: Cents): string => normaliserEspaces(formatCents(cents));

/** Montant formaté sans les centimes quand ils sont nuls, sûr pour le PDF. */
export const euroCourt = (cents: Cents): string => normaliserEspaces(formatCentsCompact(cents));


/** Nombre formaté à la française (virgule décimale), sûr pour le PDF. */
export function nombreFr(valeur: number, decimales = 2): string {
  return normaliserEspaces(
    new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: decimales,
      maximumFractionDigits: decimales,
    }).format(valeur),
  );
}

/** Puissance en watts, avec son équivalent en kilowatts. */
export function puissanceFr(watts: number): { w: string; kw: string } {
  return { w: `${nombreFr(watts, 0)} W`, kw: `${nombreFr(watts / 1000, 2)} kW` };
}
