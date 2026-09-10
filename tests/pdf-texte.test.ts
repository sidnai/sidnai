import { describe, expect, it } from 'vitest';
import { assainirPourPdf, texteSurPdf } from '@/lib/pdf/texte';
import { formatCents } from '@/lib/money';

describe('Assainissement des textes PDF', () => {
  it("remplace l'espace fine insécable du formatage monétaire", () => {
    // Sans ce remplacement, les montants se chevauchent dans le PDF.
    const montant = formatCents(1_977_200);
    expect(montant).toContain(' ');
    expect(texteSurPdf(montant)).toBe('19 772,00 €');
  });

  it('remplace les caractères mathématiques absents de WinAnsi', () => {
    expect(texteSurPdf('ΔT')).toBe('DeltaT');
    expect(texteSurPdf('20 − 7')).toBe('20 - 7');
    expect(texteSurPdf('surface ≤ 90 m²')).toBe('surface <= 90 m²');
  });

  it('conserve les caractères français et les symboles valides', () => {
    const texte = 'Été — « Bonus écologique » : 1 382 € · 120 m² · 45 °C × 2';
    expect(texteSurPdf(texte)).toBe(texte);
  });

  it('neutralise un caractère non rendu plutôt que de casser la mise en page', () => {
    // Un commentaire saisi au téléphone peut contenir n'importe quoi.
    // Le caractère devient une espace : le texte reste lisible et la ligne
    // conserve une largeur mesurable.
    expect(texteSurPdf('Accès difficile 🚧 côté rue')).toBe('Accès difficile   côté rue');
    expect(texteSurPdf('Accès difficile 🚧 côté rue')).not.toContain('🚧');
  });

  it('assainit récursivement une structure de données', () => {
    const donnees = {
      titre: 'ΔT retenu',
      montants: [formatCents(500_000)],
      imbrique: { note: 'écart − 3' },
      nombre: 42,
      absent: null,
    };
    const propre = assainirPourPdf(donnees);
    expect(propre.titre).toBe('DeltaT retenu');
    expect(propre.montants[0]).toBe('5 000,00 €');
    expect(propre.imbrique.note).toBe('écart - 3');
    expect(propre.nombre).toBe(42);
    expect(propre.absent).toBeNull();
  });

  it('laisse les images intactes', () => {
    const logo = Buffer.from([1, 2, 3]);
    const propre = assainirPourPdf({ logo, nom: 'ΔT' });
    expect(Buffer.isBuffer(propre.logo)).toBe(true);
    expect(propre.logo).toBe(logo);
  });
});
