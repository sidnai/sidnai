/**
 * CSV minimal, sans dépendance : lecture ligne à ligne (fichiers INSEE de
 * plusieurs centaines de Mo) et écriture compatible Excel français
 * (séparateur « ; », BOM UTF-8).
 */

export function detecterSeparateur(entete: string): string {
  const candidats = [';', ',', '\t'];
  let meilleur = ',';
  let max = -1;
  for (const c of candidats) {
    const n = entete.split(c).length;
    if (n > max) {
      max = n;
      meilleur = c;
    }
  }
  return meilleur;
}

/** Découpe une ligne CSV (guillemets RFC 4180, sans retour à la ligne interne). */
export function decouperLigne(ligne: string, sep: string): string[] {
  const res: string[] = [];
  let champ = '';
  let entreGuillemets = false;
  for (let i = 0; i < ligne.length; i += 1) {
    const ch = ligne[i]!;
    if (entreGuillemets) {
      if (ch === '"') {
        if (ligne[i + 1] === '"') {
          champ += '"';
          i += 1;
        } else entreGuillemets = false;
      } else champ += ch;
    } else if (ch === '"') entreGuillemets = true;
    else if (ch === sep) {
      res.push(champ);
      champ = '';
    } else champ += ch;
  }
  res.push(champ);
  return res;
}

function echapper(v: unknown, sep: string): string {
  if (v === null || v === undefined) return '';
  const s = Array.isArray(v) ? v.join(' ') : String(v);
  return /["\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function versCsv<T extends object>(lignes: T[], colonnes: Array<keyof T & string>, sep = ';'): string {
  const corps = lignes.map((l) =>
    colonnes.map((c) => echapper((l as Record<string, unknown>)[c], sep)).join(sep),
  );
  return `﻿${[colonnes.join(sep), ...corps].join('\r\n')}\r\n`;
}
