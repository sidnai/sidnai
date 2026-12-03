/**
 * Croise les DPE et les revenus carroyés INSEE, puis produit les rues cibles.
 *
 *   npx tsx scripts/prospection/cibler.mts \
 *     --dpe prospection-data/dpe-69.ndjson \
 *     --filosofi prospection-data/carreaux_200m_met.csv \
 *     --url-base https://votre-site.fr/eligibilite
 *
 * Options :
 *   --dpe <fichier>         NDJSON produit par telecharger-dpe.mts
 *   --filosofi <fichier>    CSV Filosofi carroyé 200 m (INSEE)
 *   --sortie <dossier>      Défaut : prospection-data/campagne-<date>
 *   --url-base <url>        Page du simulateur ; ajoute la colonne url_qr
 *   --parametres <json>     Surcharge de PARAMETRES_DEFAUT (poids, filtres)
 *   --adresses              Exporte aussi la liste adresse par adresse
 *                           (donnée personnelle : voir docs/prospection)
 *
 * Fichiers produits :
 *   zones.csv           Rues classées par potentiel, avec code de suivi
 *   carreaux.geojson    Carreaux concernés, à ouvrir dans uMap ou QGIS
 *   rapport.md          Statistiques et contrôles de qualité
 *   adresses.csv        (option --adresses uniquement)
 */
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import {
  PARAMETRES_DEFAUT,
  carreauDepuisLigne,
  cibler,
  codeZone,
  normaliserDpe,
  type Carreau,
  type Logement,
  type ParametresCiblage,
} from '../../src/lib/prospection/ciblage';
import { decouperLigne, detecterSeparateur, versCsv } from '../../src/lib/prospection/csv';
import { polygoneCarreau } from '../../src/lib/prospection/projections';

function option(nom: string): string | undefined {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const fichierDpe = option('dpe');
const fichierFilosofi = option('filosofi');
if (!fichierDpe || !fichierFilosofi) {
  console.error('Usage : --dpe <fichier.ndjson> --filosofi <carreaux.csv> [--sortie dossier] [--url-base url] [--adresses]');
  process.exit(1);
}
const dossier = option('sortie') ?? `prospection-data/campagne-${new Date().toISOString().slice(0, 10)}`;
const urlBase = option('url-base');
const avecAdresses = process.argv.includes('--adresses');
const fichierParams = option('parametres');
const parametres: ParametresCiblage = fichierParams
  ? { ...PARAMETRES_DEFAUT, ...JSON.parse(readFileSync(fichierParams, 'utf8')) }
  : PARAMETRES_DEFAUT;

// 1. DPE -------------------------------------------------------------------
const logements: Logement[] = [];
for await (const ligne of createInterface({ input: createReadStream(fichierDpe) })) {
  if (!ligne.trim()) continue;
  logements.push(normaliserDpe(JSON.parse(ligne)));
}
const carreauxUtiles = new Set(logements.map((l) => l.idCarreau).filter((c): c is string => !!c));
console.log(`DPE lus : ${logements.length} — carreaux concernés : ${carreauxUtiles.size}`);

// 2. Filosofi (lecture en flux, on ne garde que les carreaux utiles) -------
const carreaux = new Map<string, Carreau>();
let entete: string[] | null = null;
let sep = ',';
for await (const ligne of createInterface({ input: createReadStream(fichierFilosofi) })) {
  if (!entete) {
    const propre = ligne.replace(/^﻿/, '');
    sep = detecterSeparateur(propre);
    entete = decouperLigne(propre, sep).map((c) => c.trim());
    if (!entete.some((c) => /^(idcar_200m|idinspire)$/i.test(c))) {
      console.error(`✘ Colonne idcar_200m introuvable dans ${fichierFilosofi} : ${entete.slice(0, 12).join(', ')}…`);
      process.exit(1);
    }
    entete = entete.map((c) => (/^idinspire$/i.test(c) ? 'idcar_200m' : c.toLowerCase()));
    continue;
  }
  const valeurs = decouperLigne(ligne, sep);
  const idIndex = entete.indexOf('idcar_200m');
  if (!carreauxUtiles.has(valeurs[idIndex] ?? '')) continue;
  const enreg: Record<string, string> = {};
  entete.forEach((c, i) => (enreg[c] = valeurs[i] ?? ''));
  const c = carreauDepuisLigne(enreg);
  if (c) carreaux.set(c.id, c);
}
console.log(`Carreaux Filosofi retrouvés : ${carreaux.size} / ${carreauxUtiles.size}`);

// 3. Ciblage ---------------------------------------------------------------
const res = cibler(logements, carreaux, parametres);
mkdirSync(dossier, { recursive: true });

const zones = res.zones.map((z, rang) => ({
  rang: rang + 1,
  ...z,
  nb_carreaux: z.carreaux.length,
  url_qr: urlBase ? `${urlBase}${urlBase.includes('?') ? '&' : '?'}z=${encodeURIComponent(z.codeZone)}` : '',
}));
writeFileSync(
  join(dossier, 'zones.csv'),
  versCsv(zones, [
    'rang', 'codeZone', 'commune', 'codePostal', 'rue', 'logements', 'fioul', 'gaz', 'autresFossiles',
    'etiquetteG', 'etiquetteF', 'etiquetteE', 'scoreMoyen', 'potentiel', 'niveauVieMoyen',
    'partMenagesPauvres', 'partProprietaires', 'nb_carreaux', 'carreauxEstimes', 'url_qr',
  ]),
);

// GeoJSON : un polygone par carreau contenant au moins un logement retenu.
const parCarreau = new Map<string, { cibles: number; score: number }>();
for (const l of res.logements) {
  if (!l.idCarreau) continue;
  const a = parCarreau.get(l.idCarreau) ?? { cibles: 0, score: 0 };
  a.cibles += 1;
  a.score += l.score;
  parCarreau.set(l.idCarreau, a);
}
const features = [...parCarreau.entries()].flatMap(([id, a]) => {
  const poly = polygoneCarreau(id);
  if (!poly) return [];
  const c = carreaux.get(id);
  return [{
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [poly] },
    properties: {
      id,
      logements_cibles: a.cibles,
      score_moyen: Math.round((a.score / a.cibles) * 10) / 10,
      niveau_vie_moyen: c?.niveauVieMoyen ? Math.round(c.niveauVieMoyen) : null,
      part_menages_pauvres: c?.partMenagesPauvres ?? null,
      part_proprietaires: c?.partProprietaires ?? null,
      valeurs_estimees: c?.estime ?? null,
    },
  }];
});
writeFileSync(join(dossier, 'carreaux.geojson'), JSON.stringify({ type: 'FeatureCollection', features }));

if (avecAdresses) {
  const adresses = res.logements.map((l) => ({
    codeZone: l.rue ? codeZone(l.codeInsee, l.rue) : '',
    adresse: l.adresse,
    codePostal: l.codePostal,
    commune: l.commune,
    energie: l.energie,
    etiquette: l.etiquette,
    dateDpe: l.dateDpe,
    score: l.score,
  }));
  writeFileSync(
    join(dossier, 'adresses.csv'),
    versCsv(adresses, ['codeZone', 'adresse', 'codePostal', 'commune', 'energie', 'etiquette', 'dateDpe', 'score']),
  );
}

const s = res.statistiques;
const top = zones.slice(0, 15);
writeFileSync(
  join(dossier, 'rapport.md'),
  `# Ciblage canal 1 — ${new Date().toISOString().slice(0, 10)}

| Contrôle | Valeur |
|---|---|
| DPE lus | ${s.dpeLus} |
| Adresses uniques (DPE le plus récent) | ${s.adressesUniques} |
| Maisons cibles (énergie ${parametres.energiesCibles.join('/')} · étiquette ${parametres.etiquettesCibles.join('/')}) | ${s.logementsCibles} |
| … sans coordonnées | ${s.sansPosition} |
| … sans carreau Filosofi (score revenus = 0) | ${s.sansCarreau} |
| … exclues (carreau < ${Math.round(parametres.partProprietairesMin * 100)} % de propriétaires) | ${s.exclusProprietaires} |
| Rues retenues (≥ ${parametres.logementsMinParRue} maisons cibles) | ${s.zones} |

Poids du score : ${JSON.stringify(parametres.poids)} — heuristiques à recalibrer
avec \`bilan-campagne.mts\` après la première vague.

## 15 premières rues

| # | Code | Commune | Rue | Maisons | Fioul | Gaz | Score moyen | Niveau de vie moyen |
|---|---|---|---|---|---|---|---|---|
${top.map((z) => `| ${z.rang} | ${z.codeZone} | ${z.commune} | ${z.rue} | ${z.logements} | ${z.fioul} | ${z.gaz} | ${z.scoreMoyen} | ${z.niveauVieMoyen ?? '—'} € |`).join('\n')}

Rappel : le niveau de vie est une moyenne de carreau, pas le revenu d'un foyer.
L'éligibilité Bleu/Jaune se vérifie sur l'avis d'imposition.
`,
);

console.log(`✔ ${s.logementsCibles} maisons cibles, ${s.zones} rues → ${dossier}/zones.csv`);
if (avecAdresses) console.log(`  Liste adresse par adresse → ${dossier}/adresses.csv (donnée personnelle)`);
