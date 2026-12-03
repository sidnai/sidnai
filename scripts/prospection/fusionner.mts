/**
 * Fusionne les résultats départementaux de campagne-france.sh.
 *
 *   npx tsx scripts/prospection/fusionner.mts --dossier prospection-data/france
 *
 * Produit dans le dossier : zones-france.csv (classement national par
 * potentiel), adresses-france.csv, synthese.md (totaux par département).
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decouperLigne } from '../../src/lib/prospection/csv';

const i = process.argv.indexOf('--dossier');
const dossier = i >= 0 ? process.argv[i + 1]! : 'prospection-data/france';

function lire(fichier: string): { entete: string[]; lignes: string[][] } {
  const brut = readFileSync(fichier, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  return { entete: decouperLigne(brut[0] ?? '', ';'), lignes: brut.slice(1).map((l) => decouperLigne(l, ';')) };
}
const echapper = (s: string) => (/[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const ligneCsv = (v: string[]) => v.map(echapper).join(';');

interface Stat { dep: string; dpe: number; uniques: number; cibles: number; exclus: number; zones: number; adresses: number }
const stats: Stat[] = [];
let enteteZones: string[] | null = null;
const zones: string[][] = [];
let enteteAdresses: string[] | null = null;
const adresses: string[] = [];

const deps = readdirSync(dossier, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(dossier, d.name, 'zones.csv')))
  .map((d) => d.name)
  .sort();

for (const dep of deps) {
  const z = lire(join(dossier, dep, 'zones.csv'));
  enteteZones ??= ['departement', ...z.entete.filter((c) => c !== 'rang')];
  const iRang = z.entete.indexOf('rang');
  for (const l of z.lignes) zones.push([dep, ...l.filter((_, k) => k !== iRang)]);

  let nbAdresses = 0;
  const fa = join(dossier, dep, 'adresses.csv');
  if (existsSync(fa)) {
    const a = lire(fa);
    enteteAdresses ??= ['departement', ...a.entete];
    for (const l of a.lignes) adresses.push(ligneCsv([dep, ...l]));
    nbAdresses = a.lignes.length;
  }

  const rapport = readFileSync(join(dossier, dep, 'rapport.md'), 'utf8');
  const val = (motif: RegExp) => Number(motif.exec(rapport)?.[1] ?? 0);
  stats.push({
    dep,
    dpe: val(/DPE lus \| (\d+)/),
    uniques: val(/Adresses uniques[^|]*\| (\d+)/),
    cibles: val(/Maisons cibles[^|]*\| (\d+)/),
    exclus: val(/exclues[^|]*\| (\d+)/),
    zones: val(/Rues retenues[^|]*\| (\d+)/),
    adresses: nbAdresses,
  });
}

if (!enteteZones) {
  console.error(`Aucun résultat départemental dans ${dossier}`);
  process.exit(1);
}
const iPot = enteteZones.indexOf('potentiel');
zones.sort((a, b) => Number(b[iPot]) - Number(a[iPot]));
writeFileSync(
  join(dossier, 'zones-france.csv'),
  `﻿${['rang_national', ...enteteZones].join(';')}\r\n${zones.map((z, k) => ligneCsv([String(k + 1), ...z])).join('\r\n')}\r\n`,
);
if (enteteAdresses) {
  writeFileSync(join(dossier, 'adresses-france.csv'), `﻿${enteteAdresses.join(';')}\r\n${adresses.join('\r\n')}\r\n`);
}

const somme = (k: keyof Omit<Stat, 'dep'>) => stats.reduce((s, x) => s + x[k], 0);
const fmt = (n: number) => n.toLocaleString('fr-FR');
const iCommune = enteteZones.indexOf('commune');
const iRue = enteteZones.indexOf('rue');
const iLog = enteteZones.indexOf('logements');
const iScore = enteteZones.indexOf('scoreMoyen');
writeFileSync(
  join(dossier, 'synthese.md'),
  `# Ciblage canal 1 — France métropolitaine (${new Date().toISOString().slice(0, 10)})

| Indicateur | Total |
|---|---|
| Départements traités | ${stats.length} |
| DPE « maison » téléchargés | ${fmt(somme('dpe'))} |
| Adresses uniques (DPE le plus récent) | ${fmt(somme('uniques'))} |
| Maisons cibles (fossile, E-G) | ${fmt(somme('cibles'))} |
| … exclues (quartier de locataires) | ${fmt(somme('exclus'))} |
| **Adresses retenues (adresses-france.csv)** | **${fmt(somme('adresses'))}** |
| **Rues retenues (≥ 3 maisons cibles)** | **${fmt(somme('zones'))}** |

## 20 premières rues de France (par potentiel)

| # | Dép. | Commune | Rue | Maisons | Score moyen |
|---|---|---|---|---|---|
${zones.slice(0, 20).map((z, k) => `| ${k + 1} | ${z[0]} | ${z[iCommune]} | ${z[iRue]} | ${z[iLog]} | ${z[iScore]} |`).join('\n')}

## Par département

| Dép. | DPE | Maisons cibles | Adresses retenues | Rues |
|---|---|---|---|---|
${stats.map((s) => `| ${s.dep} | ${fmt(s.dpe)} | ${fmt(s.cibles)} | ${fmt(s.adresses)} | ${fmt(s.zones)} |`).join('\n')}

Rappel : une adresse retenue est une PROBABILITÉ de zone, pas un foyer
éligible. Le profil Bleu/Jaune se vérifie sur l'avis d'imposition.
`,
);
console.log(`✔ ${stats.length} départements · ${fmt(somme('adresses'))} adresses · ${fmt(somme('zones'))} rues → ${dossier}/synthese.md`);
