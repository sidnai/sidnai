/**
 * Assainissement des textes destinés aux PDF.
 *
 * Les polices standard du PDF (Helvetica) utilisent l'encodage WinAnsi. Tout
 * caractère absent de cet encodage n'est pas rendu : le glyphe disparaît ET la
 * mesure de la ligne devient fausse, ce qui fait se chevaucher les textes.
 *
 * Un commentaire saisi par le commercial peut contenir n'importe quoi. On
 * assainit donc l'intégralité des données juste avant le rendu, plutôt que de
 * compter sur la vigilance de chaque appel.
 */

/** Caractères courants hors WinAnsi, remplacés par un équivalent lisible. */
const REMPLACEMENTS: Record<string, string> = {
  ' ': ' ', // espace fine insécable (formatage monétaire français)
  ' ': ' ', // espace fine
  ' ': ' ', // espace insécable
  ' ': ' ',
  '−': '-', // signe moins mathématique
  '‐': '-',
  '‑': '-',
  '‒': '-',
  'Δ': 'Delta', // ΔT
  '∆': 'Delta',
  'η': 'eta',   // ηs, efficacité saisonnière
  'θ': 'theta',
  'α': 'alpha',
  'β': 'beta',
  'γ': 'gamma',
  'λ': 'lambda',
  'ρ': 'rho',
  'Σ': 'Somme',
  'Ω': 'Ohm',
  'π': 'pi',
  '≤': '<=',
  '≥': '>=',
  '≠': '!=',
  '≈': '~',
  '′': "'",
  '″': '"',
  '­': '', // trait d'union conditionnel
  '​': '',
  '﻿': '',
};

/**
 * Caractères de la plage 0x80-0x9F propres à WinAnsi (CP1252) : euro,
 * guillemets typographiques, tirets cadratins, puce… Ils sont valides.
 */
const WINANSI_SUPPLEMENT = new Set([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160,
  0x2039, 0x0152, 0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
  0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);

function caractereSupporte(codePoint: number): boolean {
  if (codePoint === 0x0a || codePoint === 0x0d || codePoint === 0x09) return true;
  if (codePoint >= 0x20 && codePoint <= 0x7e) return true;
  if (codePoint >= 0xa0 && codePoint <= 0xff) return true;
  return WINANSI_SUPPLEMENT.has(codePoint);
}

/** Rend une chaîne sûre pour le rendu PDF. */
export function texteSurPdf(valeur: string): string {
  let resultat = '';
  for (const caractere of valeur) {
    const remplacement = REMPLACEMENTS[caractere];
    if (remplacement !== undefined) {
      resultat += remplacement;
      continue;
    }
    const codePoint = caractere.codePointAt(0) ?? 0;
    // Un caractère non rendu fausse la mise en page : on le remplace par une
    // espace plutôt que de le laisser corrompre le document.
    resultat += caractereSupporte(codePoint) ? caractere : ' ';
  }
  return resultat;
}

/**
 * Assainit récursivement toutes les chaînes d'une structure de données.
 * Les Buffer (images) et les Date sont laissés intacts.
 */
export function assainirPourPdf<T>(valeur: T): T {
  if (typeof valeur === 'string') return texteSurPdf(valeur) as unknown as T;
  if (valeur === null || valeur === undefined) return valeur;
  if (Buffer.isBuffer(valeur) || valeur instanceof Date) return valeur;
  if (Array.isArray(valeur)) return valeur.map((element) => assainirPourPdf(element)) as unknown as T;
  if (typeof valeur === 'object') {
    const sortie: Record<string, unknown> = {};
    for (const [cle, contenu] of Object.entries(valeur as Record<string, unknown>)) {
      sortie[cle] = assainirPourPdf(contenu);
    }
    return sortie as unknown as T;
  }
  return valeur;
}
