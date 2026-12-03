/**
 * Mesure le rendement d'une vague de courriers, par rue et par tranche de score.
 *
 *   npx tsx scripts/prospection/bilan-campagne.mts \
 *     --zones prospection-data/campagne-2026-12-03/zones.csv \
 *     --retours retours.csv
 *
 * zones.csv : celui produit par cibler.mts. Si une colonne « envois » a été
 *             ajoutée (courriers réellement distribués), elle est utilisée ;
 *             sinon on prend « logements ».
 * retours.csv : une ligne par contact reçu, colonnes code_zone ; statut
 *             (REPONSE, QUALIFIE ou SIGNE). Le code zone arrive avec le QR code.
 */
import { readFileSync } from 'node:fs';
import { bilanCampagne } from '../../src/lib/prospection/ciblage';
import { decouperLigne, detecterSeparateur } from '../../src/lib/prospection/csv';

function option(nom: string): string | undefined {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function lire(fichier: string): Array<Record<string, string>> {
  const lignes = readFileSync(fichier, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const sep = detecterSeparateur(lignes[0] ?? '');
  const entete = decouperLigne(lignes[0] ?? '', sep).map((c) => c.trim().toLowerCase());
  return lignes.slice(1).map((l) => {
    const v = decouperLigne(l, sep);
    return Object.fromEntries(entete.map((c, i) => [c, (v[i] ?? '').trim()]));
  });
}

const fz = option('zones');
const fr = option('retours');
if (!fz || !fr) {
  console.error('Usage : --zones zones.csv --retours retours.csv');
  process.exit(1);
}

const zones = lire(fz).map((z) => ({
  codeZone: z.codezone ?? '',
  scoreMoyen: Number(z.scoremoyen),
  envois: Number(z.envois || z.logements),
}));
const statuts = new Set(['REPONSE', 'QUALIFIE', 'SIGNE']);
const retours = lire(fr)
  .map((r) => ({ codeZone: r.code_zone ?? r.codezone ?? '', statut: (r.statut ?? 'REPONSE').toUpperCase() }))
  .filter((r): r is { codeZone: string; statut: 'REPONSE' | 'QUALIFIE' | 'SIGNE' } => statuts.has(r.statut));

const b = bilanCampagne(zones, retours);
const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
console.log('\nTaux de réponse par tranche de score');
console.log('Tranche   Envois  Réponses  Signatures  Taux');
for (const t of b.parTranche) {
  console.log(`${t.tranche.padEnd(9)} ${String(t.envois).padStart(6)}  ${String(t.reponses).padStart(8)}  ${String(t.signatures).padStart(10)}  ${pct(t.tauxReponse)}`);
}
console.log('\n10 meilleures rues');
for (const z of b.parZone.slice(0, 10)) {
  console.log(`${z.codeZone}  ${z.reponses}/${z.envois}  (${pct(z.tauxReponse)}), ${z.signatures} signature(s)`);
}
console.log('\nSi le taux ne croît pas avec le score, ajustez les poids (--parametres) avant la vague suivante.');
