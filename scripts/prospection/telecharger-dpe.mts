/**
 * Télécharge les DPE « maison » d'un département depuis l'open data ADEME.
 *
 *   npx tsx scripts/prospection/telecharger-dpe.mts --departement 69
 *   npx tsx scripts/prospection/telecharger-dpe.mts --verifier
 *
 * Options :
 *   --departement <code>   Code département BAN (« 01 », « 2A », « 69 »…)
 *   --sortie <fichier>     Défaut : prospection-data/dpe-<dep>.ndjson
 *   --dataset <id>         Défaut : dpe03existant (DPE logements existants)
 *   --verifier             Contrôle que les champs attendus existent encore
 *
 * On télécharge TOUTES les étiquettes et TOUTES les énergies : le moteur garde
 * le DPE le plus récent de chaque adresse AVANT de filtrer. Un pré-filtrage
 * ici laisserait passer des maisons déjà passées à la PAC.
 *
 * Source : data.ademe.fr — Licence Ouverte Etalab 2.0.
 */
import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { CHAMPS_DPE_ADEME } from '../../src/lib/prospection/ciblage';

const BASE = 'https://data.ademe.fr/data-fair/api/v1/datasets';

function option(nom: string): string | undefined {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const drapeau = (nom: string) => process.argv.includes(`--${nom}`);

const dataset = option('dataset') ?? 'dpe03existant';
const CHAMP_DEPARTEMENT = 'code_departement_ban';
const champs = Object.values(CHAMPS_DPE_ADEME);

async function lireJson(url: string): Promise<any> {
  for (let essai = 1; essai <= 5; essai += 1) {
    try {
      const r = await fetch(url, { headers: { accept: 'application/json' } });
      if (r.ok) return await r.json();
      if (r.status < 500 && r.status !== 429) throw new Error(`HTTP ${r.status} : ${await r.text()}`);
    } catch (e) {
      if (essai === 5) throw e;
    }
    await new Promise((res) => setTimeout(res, 2 ** essai * 1000));
  }
  throw new Error('inaccessible');
}

if (drapeau('verifier')) {
  const schema: Array<{ key: string }> = await lireJson(`${BASE}/${dataset}/schema`);
  const cles = new Set(schema.map((c) => c.key));
  const manquants = [...champs, CHAMP_DEPARTEMENT].filter((c) => !c.startsWith('_') && !cles.has(c));
  if (manquants.length === 0) {
    console.log(`✔ Jeu ${dataset} : les ${champs.length} champs attendus sont présents.`);
  } else {
    console.log(`✘ Champs absents du jeu ${dataset} : ${manquants.join(', ')}`);
    console.log('  Corrigez CHAMPS_DPE_ADEME dans src/lib/prospection/ciblage.ts.');
    console.log(`  Champs disponibles : ${[...cles].sort().join(', ')}`);
    process.exit(1);
  }
  process.exit(0);
}

const dep = option('departement');
if (!dep || !/^(\d{2}|2A|2B|97\d)$/i.test(dep)) {
  console.error('Indiquez --departement <code>, par ex. --departement 69');
  process.exit(1);
}
const sortie = option('sortie') ?? `prospection-data/dpe-${dep.toUpperCase()}.ndjson`;
mkdirSync(dirname(sortie), { recursive: true });

const params = new URLSearchParams({
  size: '10000',
  select: champs.join(','),
  qs: `${CHAMPS_DPE_ADEME.typeBatiment}:"maison"`,
  [`${CHAMP_DEPARTEMENT}_eq`]: dep.toUpperCase(),
});
let url: string | undefined = `${BASE}/${dataset}/lines?${params}`;
const flux = createWriteStream(sortie);
let total = 0;
let attendu = 0;
while (url) {
  const page: { total: number; next?: string; results: unknown[] } = await lireJson(url);
  attendu = page.total;
  for (const ligne of page.results) flux.write(`${JSON.stringify(ligne)}\n`);
  total += page.results.length;
  process.stdout.write(`\r${total} / ${attendu} DPE`);
  url = page.results.length > 0 ? page.next : undefined;
}
flux.end();
console.log(`\n✔ ${total} DPE « maison » du département ${dep} → ${sortie}`);
