/** Palette et styles partagés par tous les documents PDF. */

import { StyleSheet } from '@react-pdf/renderer';

export const COULEURS = {
  encre: '#0a1628',
  encreClair: '#26415f',
  gris: '#55708f',
  grisTresClair: '#e2e9f1',
  fond: '#f3f6fa',
  flamme: '#d94f14',
  flammeClair: '#fff4ee',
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
  h1: { fontSize: 20, fontFamily: 'Helvetica-Bold', color: COULEURS.encre },
  h2: { fontSize: 13, fontFamily: 'Helvetica-Bold', color: COULEURS.encre, marginBottom: 8 },
  h3: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: COULEURS.encreClair, marginBottom: 4 },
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
