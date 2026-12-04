/**
 * Canal 2 — acheteurs récents d'une maison « passoire » : DVF × DPE.
 *
 *   npx tsx scripts/prospection/acheteurs-dvf.mts --departement 23
 *   npx tsx scripts/prospection/acheteurs-dvf.mts --france
 *   npx tsx scripts/prospection/acheteurs-dvf.mts --france --importer
 *   npx tsx scripts/prospection/acheteurs-dvf.mts --importer-seul
 *
 * Options :
 *   --departement <code>   un département (« 01 », « 2A »…) ; répétable
 *   --france               les 96 départements métropolitains (Corse comprise)
 *   --mois <n>             ventes des n derniers mois (défaut 24)
 *   --reference <date>     date de référence AAAA-MM-JJ (défaut : aujourd'hui)
 *   --dpe <dossier>        NDJSON DPE par département (défaut prospection-data/france/dpe)
 *   --sortie <dossier>     défaut prospection-data/acheteurs
 *   --forcer               recalcule les départements déjà traités (sans retélécharger
 *                          les fichiers DVF déjà en cache dans <sortie>/dvf)
 *   --importer             charge ensuite les CSV en base (AdresseProspection ACHAT_DVF)
 *   --importer-seul        n'effectue que l'import des CSV déjà produits
 *   --reimporter           réimporte aussi les départements déjà importés
 *
 * Reprise : un département dont le CSV et le bilan existent est sauté ; les
 * fichiers DVF déjà téléchargés sont réutilisés ; l'import est idempotent et
 * marque chaque département importé (<dep>.importe).
 *
 * Sources : DVF géolocalisées (Etalab, files.data.gouv.fr/geo-dvf) et DPE
 * ADEME — Licence Ouverte 2.0. Conditions de réutilisation de DVF : voir
 * docs/prospection/canal-2-acheteurs-dvf.md (interdiction de réidentifier).
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { CHAMPS_DPE_ADEME, dernierDpeParAdresse, normaliserDpe } from '../../src/lib/prospection/ciblage';
import { cleAdresse } from '../../src/lib/prospection/crm';
import { decouperLigne, versCsv } from '../../src/lib/prospection/csv';
import {
  PARAMETRES_ACHETEURS,
  anneesFenetre,
  avecNumero,
  ciblerAcheteurs,
  indexerDpe,
  normaliserVente,
  statistiquesVides,
  type DpeAdresse,
  type StatistiquesAcheteurs,
  type VenteDvf,
} from '../../src/lib/prospection/dvf';

const BASE_DVF = 'https://files.data.gouv.fr/geo-dvf/latest/csv';

function option(nom: string): string | undefined {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function options(nom: string): string[] {
  const res: string[] = [];
  process.argv.forEach((a, i) => {
    if (a === `--${nom}` && process.argv[i + 1]) res.push(process.argv[i + 1]!);
  });
  return res;
}
const drapeau = (nom: string) => process.argv.includes(`--${nom}`);

const DEPS_METROPOLE = [
  ...Array.from({ length: 19 }, (_, i) => String(i + 1).padStart(2, '0')),
  '2A',
  '2B',
  ...Array.from({ length: 75 }, (_, i) => String(i + 21)),
];

const reference = option('reference') ?? new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(reference)) throw new Error('--reference attend une date AAAA-MM-JJ');
const mois = option('mois') ? Number(option('mois')) : PARAMETRES_ACHETEURS.moisVente;
if (!Number.isInteger(mois) || mois < 1 || mois > 120) throw new Error('--mois attend un entier entre 1 et 120');
const parametres = { ...PARAMETRES_ACHETEURS, moisVente: mois };
const dossierDpe = option('dpe') ?? 'prospection-data/france/dpe';
const sortie = option('sortie') ?? 'prospection-data/acheteurs';
const dossierDvf = join(sortie, 'dvf');
mkdirSync(dossierDvf, { recursive: true });

const deps = drapeau('france')
  ? DEPS_METROPOLE
  : options('departement').map((d) => d.toUpperCase().padStart(2, '0'));
const importerSeul = drapeau('importer-seul');
if (!importerSeul && deps.length === 0) {
  console.error('Indiquez --departement <code> ou --france (ou --importer-seul).');
  process.exit(1);
}

// ------------------------------------------------------------- DVF

/** Années publiées par Etalab ; hors ligne, années déjà présentes dans le cache local. */
async function anneesDisponibles(): Promise<number[]> {
  try {
    const r = await fetch(`${BASE_DVF}/`, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const html = await r.text();
    return [...new Set([...html.matchAll(/csv\/(\d{4})\//g)].map((m) => Number(m[1])))].sort();
  } catch (e) {
    const cache = readdirSync(dossierDvf).filter((n) => /^\d{4}$/.test(n)).map(Number).sort();
    if (!cache.length) throw new Error(`Liste DVF inaccessible (${(e as Error).message}) et aucun fichier en cache`);
    console.warn(`Liste DVF inaccessible (${(e as Error).message}) : années du cache local ${cache.join(', ')}`);
    return cache;
  }
}

/** Télécharge un fichier DVF annuel ; null s'il n'existe pas (Alsace-Moselle, Mayotte). */
async function fichierDvf(annee: number, dep: string): Promise<string | null> {
  const dossier = join(dossierDvf, String(annee));
  mkdirSync(dossier, { recursive: true });
  const fichier = join(dossier, `${dep}.csv.gz`);
  const absent = `${fichier}.absent`;
  if (existsSync(fichier)) return fichier;
  if (existsSync(absent)) return null;
  const url = `${BASE_DVF}/${annee}/departements/${dep}.csv.gz`;
  for (let essai = 1; essai <= 5; essai += 1) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(300_000) });
      if (r.status === 404) {
        writeFileSync(absent, '');
        return null;
      }
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const tmp = `${fichier}.part`;
      await pipeline(Readable.fromWeb(r.body as import('node:stream/web').ReadableStream), createWriteStream(tmp));
      renameSync(tmp, fichier);
      return fichier;
    } catch (e) {
      if (essai === 5) throw new Error(`${url} : ${(e as Error).message}`);
      await new Promise((res) => setTimeout(res, 2 ** essai * 1000));
    }
  }
  return null;
}

async function* ventes(fichier: string): AsyncGenerator<VenteDvf> {
  const rl = createInterface({ input: createReadStream(fichier).pipe(createGunzip()), crlfDelay: Infinity });
  let entete: string[] | null = null;
  for await (const l of rl) {
    if (!l) continue;
    const v = decouperLigne(l, ',');
    if (!entete) {
      entete = v;
      for (const c of ['id_mutation', 'date_mutation', 'nature_mutation', 'type_local', 'adresse_numero', 'adresse_nom_voie', 'code_postal', 'latitude', 'longitude']) {
        if (!entete.includes(c)) throw new Error(`${fichier} : colonne ${c} absente`);
      }
      continue;
    }
    const raw: Record<string, string> = {};
    entete.forEach((c, k) => (raw[c] = v[k] ?? ''));
    const vente = normaliserVente(raw);
    if (vente) yield vente;
  }
}

// ------------------------------------------------------------- DPE

async function chargerDpe(dep: string): Promise<DpeAdresse[] | null> {
  const fichier = join(dossierDpe, `${dep}.ndjson`);
  if (!existsSync(fichier)) return null;
  const rl = createInterface({ input: createReadStream(fichier, 'utf8'), crlfDelay: Infinity });
  const tous = [];
  const numeros = new Map<string, unknown>();
  for await (const l of rl) {
    if (!l.trim()) continue;
    const raw = JSON.parse(l) as Record<string, unknown>;
    const log = normaliserDpe(raw);
    numeros.set(log.idDpe, raw[CHAMPS_DPE_ADEME.numeroVoie]);
    tous.push(log);
  }
  return dernierDpeParAdresse(tous).map((l) => avecNumero(l, numeros.get(l.idDpe)));
}

// ------------------------------------------------------------- traitement

interface Bilan extends StatistiquesAcheteurs {
  departement: string;
  reference: string;
  moisVente: number;
  anneesDvf: number[];
  dvfAbsent: boolean;
  dpeUniques: number;
}

const COLONNES = [
  'departement',
  'adresse',
  'codePostal',
  'commune',
  'codeInsee',
  'dateAchat',
  'dateDpe',
  'numeroDpe',
  'energie',
  'etiquette',
  'score',
  'rapprochement',
  'distanceM',
] as const;

async function traiter(dep: string, annees: number[]): Promise<Bilan> {
  const csv = join(sortie, `${dep}.csv`);
  const json = join(sortie, `${dep}.json`);
  if (!drapeau('forcer') && existsSync(csv) && existsSync(json)) {
    return JSON.parse(readFileSync(json, 'utf8')) as Bilan;
  }
  const debut = Date.now();
  const fichiers: string[] = [];
  for (const a of annees) {
    const f = await fichierDvf(a, dep);
    if (f) fichiers.push(f);
  }
  const bilan: Bilan = {
    departement: dep,
    reference,
    moisVente: mois,
    anneesDvf: annees,
    dvfAbsent: fichiers.length === 0,
    dpeUniques: 0,
    ...statistiquesVides(),
  };
  let lignes: Array<Record<(typeof COLONNES)[number], string | number | null>> = [];
  const dpes = fichiers.length ? await chargerDpe(dep) : null;
  if (dpes) {
    const index = indexerDpe(dpes);
    bilan.dpeUniques = index.taille;
    const toutes: VenteDvf[] = [];
    for (const f of fichiers) for await (const v of ventes(f)) toutes.push(v);
    const res = ciblerAcheteurs(toutes, index, reference, parametres);
    Object.assign(bilan, res.statistiques);
    lignes = res.cibles.map((c) => ({
      departement: dep,
      adresse: c.dpe.adresse,
      codePostal: c.dpe.codePostal,
      commune: c.dpe.commune,
      codeInsee: c.dpe.codeInsee,
      dateAchat: c.vente.dateMutation,
      dateDpe: c.dpe.dateDpe,
      numeroDpe: c.dpe.idDpe,
      energie: c.dpe.energie,
      etiquette: c.dpe.etiquette,
      score: c.score,
      rapprochement: c.mode,
      distanceM: c.distanceM === null ? null : Math.round(c.distanceM),
    }));
  }
  writeFileSync(`${csv}.tmp`, versCsv(lignes, [...COLONNES]));
  renameSync(`${csv}.tmp`, csv);
  writeFileSync(json, JSON.stringify(bilan, null, 2));
  const duree = Math.round((Date.now() - debut) / 1000);
  console.log(
    bilan.dvfAbsent
      ? `· ${dep} : absent de DVF (Alsace-Moselle : livre foncier)`
      : `✔ ${dep} : ${bilan.ventesMaisons} ventes de maisons, ${bilan.ventesFenetre} dans la fenêtre, ` +
          `${bilan.rapprocheesAdresse + bilan.rapprocheesGeo} rapprochées (${bilan.rapprocheesGeo} géo), ` +
          `${bilan.rejeteesCommune + bilan.rejeteesDistance} rapprochements par adresse refusés, ` +
          `${bilan.dpeDansFenetre} DPE autour de la vente, ${bilan.cibles} cibles (${duree} s)`,
  );
  return bilan;
}

// ------------------------------------------------------------- import

async function importer(depsAImporter: string[]) {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  const LOT = 2000;
  const opposees = new Set((await prisma.oppositionAdresse.findMany({ select: { cle: true } })).map((o) => o.cle));
  const total = { lues: 0, creees: 0, basculees: 0, majs: 0, ecartees: 0 };
  for (const dep of depsAImporter) {
    const csv = join(sortie, `${dep}.csv`);
    const marque = join(sortie, `${dep}.importe`);
    if (!existsSync(csv)) continue;
    if (!drapeau('reimporter') && existsSync(marque) && readFileSync(marque, 'utf8') === String(statSync(csv).mtimeMs)) continue;
    const stat = { lues: 0, creees: 0, basculees: 0, majs: 0, ecartees: 0 };
    const rl = createInterface({ input: createReadStream(csv, 'utf8'), crlfDelay: Infinity });
    let entete: string[] | null = null;
    let lot: Array<Record<string, string>> = [];
    const flush = async () => {
      if (!lot.length) return;
      const parCle = new Map<string, Record<string, string>>();
      for (const r of lot) parCle.set(cleAdresse(r.adresse!), r);
      lot = [];
      const existantes = await prisma.adresseProspection.findMany({
        where: { cle: { in: [...parCle.keys()] } },
        select: { cle: true, source: true },
      });
      const deja = new Map(existantes.map((e) => [e.cle, e.source]));
      const donnees = (cle: string, r: Record<string, string>) => ({
        departement: r.departement!,
        adresse: r.adresse!,
        codePostal: r.codePostal!,
        commune: r.commune!,
        energie: r.energie!,
        etiquette: r.etiquette!,
        dateDpe: r.dateDpe ? new Date(`${r.dateDpe}T00:00:00Z`) : null,
        score: Number(r.score),
        source: 'ACHAT_DVF' as const,
        dateAchat: new Date(`${r.dateAchat}T00:00:00Z`),
        cle,
      });
      const nouvelles = [...parCle.entries()].filter(([c]) => !deja.has(c)).map(([c, r]) => ({ ...donnees(c, r), codeZone: null }));
      if (nouvelles.length) stat.creees += (await prisma.adresseProspection.createMany({ data: nouvelles, skipDuplicates: true })).count;
      // Adresse déjà connue (canal 1 ou import précédent) : l'achat récent prime.
      // Le code zone et la vague éventuelle sont conservés.
      const majs = [...parCle.entries()].filter(([c]) => deja.has(c));
      if (majs.length) {
        await prisma.$transaction(
          majs.map(([c, r]) => {
            const { cle: _c, ...d } = donnees(c, r);
            return prisma.adresseProspection.update({ where: { cle: c }, data: d });
          }),
        );
        for (const [c] of majs) {
          if (deja.get(c) === 'DPE_FILOSOFI') stat.basculees += 1;
          else stat.majs += 1;
        }
      }
    };
    for await (const brut of rl) {
      const l = brut.replace(/^﻿/, '');
      if (!l.trim()) continue;
      const v = decouperLigne(l, ';');
      if (!entete) {
        entete = v;
        continue;
      }
      const r = Object.fromEntries(entete.map((c, k) => [c, v[k] ?? '']));
      stat.lues += 1;
      if (opposees.has(cleAdresse(r.adresse!))) {
        stat.ecartees += 1;
        continue;
      }
      lot.push(r);
      if (lot.length >= LOT) await flush();
    }
    await flush();
    writeFileSync(marque, String(statSync(csv).mtimeMs));
    for (const k of Object.keys(total) as Array<keyof typeof total>) total[k] += stat[k];
    console.log(
      `  import ${dep} : ${stat.lues} lues, ${stat.creees} créées, ${stat.basculees} adresses du canal 1 basculées, ` +
        `${stat.majs} mises à jour, ${stat.ecartees} écartées (opposition)`,
    );
  }
  const enBase = await prisma.adresseProspection.count({ where: { source: 'ACHAT_DVF' } });
  console.log(
    `✔ Import : ${total.lues} lues, ${total.creees} créées, ${total.basculees} basculées depuis le canal 1, ` +
      `${total.majs} mises à jour, ${total.ecartees} écartées (opposition) — ${enBase} adresses ACHAT_DVF en base`,
  );
  await prisma.$disconnect();
}

// ------------------------------------------------------------- principal

if (!importerSeul) {
  const dispo = await anneesDisponibles();
  const annees = anneesFenetre(reference, mois).filter((a) => dispo.includes(a));
  console.log(
    `Référence ${reference}, ventes des ${mois} derniers mois ; fichiers DVF disponibles ${dispo.join(', ')} → utilisés ${annees.join(', ')}`,
  );
  const bilans: Bilan[] = [];
  for (const dep of deps) {
    try {
      bilans.push(await traiter(dep, annees));
    } catch (e) {
      console.error(`✘ ${dep} : ${(e as Error).message}`);
    }
  }
  const somme = (k: keyof StatistiquesAcheteurs | 'dpeUniques') => bilans.reduce((s, b) => s + ((b[k] as number | undefined) ?? 0), 0);
  const synthese = {
    reference,
    moisVente: mois,
    anneesDvf: annees,
    departementsTraites: bilans.length,
    departementsAbsentsDvf: bilans.filter((b) => b.dvfAbsent).map((b) => b.departement),
    ventesMaisons: somme('ventesMaisons'),
    ventesFenetre: somme('ventesFenetre'),
    rapprocheesAdresse: somme('rapprocheesAdresse'),
    rapprocheesGeo: somme('rapprocheesGeo'),
    rejeteesCommune: somme('rejeteesCommune'),
    rejeteesDistance: somme('rejeteesDistance'),
    dpeDansFenetre: somme('dpeDansFenetre'),
    cibles: somme('cibles'),
  };
  if (drapeau('france')) writeFileSync(join(sortie, 'synthese.json'), JSON.stringify({ ...synthese, departements: bilans }, null, 2));
  console.log(JSON.stringify(synthese, null, 2));
}

if (importerSeul || drapeau('importer')) {
  await importer(importerSeul && deps.length === 0 ? DEPS_METROPOLE : deps);
}
