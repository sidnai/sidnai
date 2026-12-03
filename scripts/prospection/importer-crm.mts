/**
 * Charge le résultat du ciblage national dans le CRM (module Prospection).
 *
 *   npx tsx scripts/prospection/importer-crm.mts --dossier prospection-data/france
 *
 * Lit zones-france.csv et adresses-france.csv produits par fusionner.mts.
 * Ré-importable : les indicateurs des rues sont mis à jour, leur statut et
 * leur vague sont conservés ; les adresses de la liste d'opposition sont
 * écartées.
 */
import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { PrismaClient, type Prisma } from '@prisma/client';
import { decouperLigne } from '../../src/lib/prospection/csv';
import { cleAdresse } from '../../src/lib/prospection/crm';

const i = process.argv.indexOf('--dossier');
const dossier = i >= 0 ? process.argv[i + 1]! : 'prospection-data/france';
const prisma = new PrismaClient();
const LOT = 5000;

async function* lignes(fichier: string): AsyncGenerator<Record<string, string>> {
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

const ent = (s: string) => (s === '' ? 0 : Math.round(Number(s)));
const reelOuNull = (s: string) => (s === '' || Number.isNaN(Number(s)) ? null : Number(s));

async function importerZones(): Promise<Set<string>> {
  const fichier = join(dossier, 'zones-france.csv');
  const existantes = new Set((await prisma.zoneProspection.findMany({ select: { codeZone: true } })).map((z) => z.codeZone));
  const codes = new Set<string>();
  let nouvelles: Prisma.ZoneProspectionCreateManyInput[] = [];
  let majs = 0;
  const flush = async () => {
    if (nouvelles.length) await prisma.zoneProspection.createMany({ data: nouvelles, skipDuplicates: true });
    nouvelles = [];
  };
  for await (const r of lignes(fichier)) {
    const data = {
      rangNational: ent(r.rang_national!),
      departement: r.departement!,
      commune: r.commune!,
      codePostal: r.codePostal!,
      rue: r.rue!,
      logements: ent(r.logements!),
      fioul: ent(r.fioul!),
      gaz: ent(r.gaz!),
      autresFossiles: ent(r.autresFossiles!),
      etiquetteG: ent(r.etiquetteG!),
      etiquetteF: ent(r.etiquetteF!),
      etiquetteE: ent(r.etiquetteE!),
      scoreMoyen: Number(r.scoreMoyen),
      potentiel: Number(r.potentiel),
      niveauVieMoyen: reelOuNull(r.niveauVieMoyen!) === null ? null : Math.round(Number(r.niveauVieMoyen)),
      partMenagesPauvres: reelOuNull(r.partMenagesPauvres!),
      partProprietaires: reelOuNull(r.partProprietaires!),
    };
    codes.add(r.codeZone!);
    if (existantes.has(r.codeZone!)) {
      await prisma.zoneProspection.update({ where: { codeZone: r.codeZone! }, data });
      majs += 1;
    } else {
      nouvelles.push({ codeZone: r.codeZone!, ...data });
      if (nouvelles.length >= LOT) await flush();
    }
  }
  await flush();
  console.log(`✔ Rues : ${codes.size} (dont ${majs} mises à jour)`);
  return codes;
}

async function importerAdresses(codes: Set<string>) {
  const fichier = join(dossier, 'adresses-france.csv');
  if (!existsSync(fichier)) return console.log('· Pas de adresses-france.csv : adresses non importées');
  const opposees = new Set((await prisma.oppositionAdresse.findMany({ select: { cle: true } })).map((o) => o.cle));
  let lot: Prisma.AdresseProspectionCreateManyInput[] = [];
  let lues = 0;
  let creees = 0;
  let ecartees = 0;
  const flush = async () => {
    if (lot.length) creees += (await prisma.adresseProspection.createMany({ data: lot, skipDuplicates: true })).count;
    lot = [];
  };
  for await (const r of lignes(fichier)) {
    lues += 1;
    const cle = cleAdresse(r.adresse!);
    if (opposees.has(cle)) {
      ecartees += 1;
      continue;
    }
    lot.push({
      cle,
      codeZone: r.codeZone && codes.has(r.codeZone) ? r.codeZone : null,
      departement: r.departement!,
      adresse: r.adresse!,
      codePostal: r.codePostal!,
      commune: r.commune!,
      energie: r.energie!,
      etiquette: r.etiquette!,
      dateDpe: r.dateDpe ? new Date(r.dateDpe) : null,
      score: Number(r.score),
    });
    if (lot.length >= LOT) {
      await flush();
      if (lues % 100000 < LOT) console.log(`  … ${lues} adresses lues`);
    }
  }
  await flush();
  console.log(`✔ Adresses : ${lues} lues, ${creees} nouvelles, ${ecartees} écartées (opposition)`);
}

const codes = await importerZones();
await importerAdresses(codes);
await prisma.$disconnect();
