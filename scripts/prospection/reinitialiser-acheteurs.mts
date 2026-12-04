/**
 * Remise au propre du canal 2 (acheteurs récents) après un import fait avec
 * une règle de rapprochement fautive, puis recalcul et réimport.
 *
 *   npx tsx scripts/prospection/reinitialiser-acheteurs.mts
 *   npx tsx scripts/prospection/reinitialiser-acheteurs.mts --reference 2026-12-04
 *   npx tsx scripts/prospection/reinitialiser-acheteurs.mts --sans-recalcul   (restaure puis réimporte les CSV existants)
 *   npx tsx scripts/prospection/reinitialiser-acheteurs.mts --restaurer-seul  (étapes 1 et 2 uniquement)
 *
 * Étapes :
 *  1. Restaure le canal 1 : toute adresse ACHAT_DVF présente dans
 *     prospection-data/france/adresses-france.csv (clé `cleAdresse(adresse)`)
 *     retrouve source = DPE_FILOSOFI, dateAchat = null et les score, date de
 *     DPE, énergie et étiquette du fichier. Code zone et vague sont conservés.
 *  2. Supprime les adresses ACHAT_DVF absentes de ce fichier qui ne sont dans
 *     aucune vague (ni directement, ni par leur rue).
 *  3. Relance acheteurs-dvf.mts sur toute la France avec --forcer (recalcul à
 *     partir des fichiers DVF en cache, sans retéléchargement) puis réimporte
 *     tous les départements (--importer-seul --reimporter).
 *  4. Contrôle qu'aucun rapprochement ADRESSE des CSV ne dépasse 200 m.
 *
 * Idempotent : peut être relancé autant de fois que nécessaire.
 */
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { PrismaClient } from '@prisma/client';
import { cleAdresse } from '../../src/lib/prospection/crm';
import { decouperLigne } from '../../src/lib/prospection/csv';
import { DISTANCE_MAX_ADRESSE_M } from '../../src/lib/prospection/dvf';

function option(nom: string): string | undefined {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const drapeau = (nom: string) => process.argv.includes(`--${nom}`);

const fichierCanal1 = option('canal1') ?? 'prospection-data/france/adresses-france.csv';
const sortie = option('sortie') ?? 'prospection-data/acheteurs';
const syntheseAvant = join(sortie, 'synthese.json');
const reference =
  option('reference') ??
  (existsSync(syntheseAvant) ? (JSON.parse(readFileSync(syntheseAvant, 'utf8')) as { reference: string }).reference : undefined) ??
  new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(reference)) throw new Error('--reference attend une date AAAA-MM-JJ');

async function* lignesCsv(fichier: string): AsyncGenerator<Record<string, string>> {
  const rl = createInterface({ input: createReadStream(fichier, 'utf8'), crlfDelay: Infinity });
  let entete: string[] | null = null;
  for await (const brut of rl) {
    const l = brut.replace(/^﻿/, '');
    if (!l.trim()) continue;
    const v = decouperLigne(l, ';');
    if (!entete) {
      entete = v;
      continue;
    }
    yield Object.fromEntries(entete.map((c, k) => [c, v[k] ?? '']));
  }
}

const prisma = new PrismaClient();
const LOT = 5000;

async function compter(titre: string) {
  const parSource = await prisma.adresseProspection.groupBy({ by: ['source'], _count: { _all: true } });
  console.log(`${titre} : ${parSource.map((p) => `${p.source} ${p._count._all}`).join(', ')}`);
}

// ---------------------------------------------------------- 1. restauration

async function restaurer() {
  if (!existsSync(fichierCanal1)) throw new Error(`${fichierCanal1} introuvable`);
  await compter('Avant');
  const canal1 = new Map<string, { energie: string; etiquette: string; dateDpe: string; score: number }>();
  for await (const r of lignesCsv(fichierCanal1)) {
    canal1.set(cleAdresse(r.adresse!), {
      energie: r.energie!,
      etiquette: r.etiquette!,
      dateDpe: r.dateDpe!,
      score: Number(r.score),
    });
  }
  console.log(`Canal 1 : ${canal1.size} adresses distinctes dans ${fichierCanal1}`);

  const dvf = await prisma.adresseProspection.findMany({ where: { source: 'ACHAT_DVF' }, select: { cle: true } });
  const aRestaurer = dvf.filter((a) => canal1.has(a.cle)).map((a) => a.cle);
  let restaurees = 0;
  for (let i = 0; i < aRestaurer.length; i += LOT) {
    const cles = aRestaurer.slice(i, i + LOT);
    const v = cles.map((c) => canal1.get(c)!);
    restaurees += await prisma.$executeRaw`
      UPDATE "AdresseProspection" a
         SET source = 'DPE_FILOSOFI'::"SourceAdresse",
             "dateAchat" = NULL,
             energie = t.energie,
             etiquette = t.etiquette,
             "dateDpe" = t.date_dpe,
             score = t.score
        FROM unnest(
               ${cles}::text[],
               ${v.map((x) => x.energie)}::text[],
               ${v.map((x) => x.etiquette)}::text[],
               ${v.map((x) => (x.dateDpe ? `${x.dateDpe} 00:00:00` : null))}::timestamp[],
               ${v.map((x) => x.score)}::float8[]
             ) AS t(cle, energie, etiquette, date_dpe, score)
       WHERE a.cle = t.cle AND a.source = 'ACHAT_DVF'::"SourceAdresse"`;
  }
  console.log(`1. ${restaurees} adresses rendues au canal 1 (source DPE_FILOSOFI, dateAchat vide, score et DPE du fichier)`);

  // 2. ACHAT_DVF hors canal 1 et hors de toute vague.
  const restantes = await prisma.adresseProspection.findMany({
    where: {
      source: 'ACHAT_DVF',
      vagueId: null,
      OR: [{ codeZone: null }, { zone: { vagueId: null } }],
    },
    select: { id: true, cle: true },
  });
  const aSupprimer = restantes.filter((a) => !canal1.has(a.cle)).map((a) => a.id);
  let supprimees = 0;
  for (let i = 0; i < aSupprimer.length; i += LOT) {
    supprimees += (await prisma.adresseProspection.deleteMany({ where: { id: { in: aSupprimer.slice(i, i + LOT) } } })).count;
  }
  const gardees = await prisma.adresseProspection.count({ where: { source: 'ACHAT_DVF' } });
  console.log(`2. ${supprimees} adresses ACHAT_DVF supprimées ; ${gardees} gardées car dans une vague`);
  await compter('Après restauration');
}

// ------------------------------------------------------- 3. recalcul, import

function lancer(args: string[]) {
  console.log(`\n$ npx tsx scripts/prospection/acheteurs-dvf.mts ${args.join(' ')}`);
  const r = spawnSync('npx', ['tsx', 'scripts/prospection/acheteurs-dvf.mts', ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`acheteurs-dvf.mts a échoué (code ${r.status})`);
}

// ------------------------------------------------------------ 4. contrôle

async function controler() {
  let adresse = 0;
  let geo = 0;
  let max = 0;
  let auDela = 0;
  for (const f of readdirSync(sortie).filter((n) => /^[0-9AB]{2}\.csv$/.test(n))) {
    for await (const r of lignesCsv(join(sortie, f))) {
      if (r.rapprochement === 'GEO') geo += 1;
      if (r.rapprochement !== 'ADRESSE') continue;
      adresse += 1;
      const d = r.distanceM === '' ? null : Number(r.distanceM);
      if (d === null) continue;
      if (d > max) max = d;
      if (d > DISTANCE_MAX_ADRESSE_M) auDela += 1;
    }
  }
  console.log(
    `4. Contrôle des cibles : ${adresse} par adresse (distance max ${max} m), ${geo} par proximité ; ` +
      `${auDela} rapprochement(s) ADRESSE au-delà de ${DISTANCE_MAX_ADRESSE_M} m`,
  );
  if (auDela > 0) process.exitCode = 1;
}

await restaurer();
await prisma.$disconnect();
if (!drapeau('restaurer-seul')) {
  if (!drapeau('sans-recalcul')) lancer(['--france', '--forcer', '--reference', reference]);
  lancer(['--importer-seul', '--reimporter']);
  await controler();
  const p2 = new PrismaClient();
  const parSource = await p2.adresseProspection.groupBy({ by: ['source'], _count: { _all: true } });
  console.log(`État final : ${parSource.map((p) => `${p.source} ${p._count._all}`).join(', ')}`);
  await p2.$disconnect();
}
