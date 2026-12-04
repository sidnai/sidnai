import { describe, expect, it } from 'vitest';
import {
  PARAMETRES_DEFAUT,
  bilanCampagne,
  carreauDepuisLigne,
  cibler,
  classerEnergie,
  codeZone,
  dernierDpeParAdresse,
  normaliserDpe,
  type Carreau,
} from '@/lib/prospection/ciblage';
import { decouperLigne, detecterSeparateur, versCsv } from '@/lib/prospection/csv';
import {
  idCarreauDepuisWgs84,
  lambert93VersWgs84,
  laeaVersWgs84,
  polygoneCarreau,
  wgs84VersLaea,
  wgs84VersLambert93,
} from '@/lib/prospection/projections';

describe('Projections', () => {
  it('Lambert 93 : le point d’origine (46,5° N ; 3° E) donne (700 000 ; 6 600 000)', () => {
    const p = wgs84VersLambert93({ lat: 46.5, lon: 3 });
    expect(p.x).toBeCloseTo(700_000, 3);
    expect(p.y).toBeCloseTo(6_600_000, 3);
  });

  it('Lambert 93 : aller-retour au millimètre', () => {
    for (const pt of [{ lat: 45.764, lon: 4.8357 }, { lat: 48.853, lon: 2.3499 }, { lat: 43.2965, lon: 5.3698 }]) {
      const back = lambert93VersWgs84(wgs84VersLambert93(pt));
      expect(back.lat).toBeCloseTo(pt.lat, 8);
      expect(back.lon).toBeCloseTo(pt.lon, 8);
    }
  });

  it('LAEA : exemple officiel IOGP 7-2 (50° N ; 5° E)', () => {
    const p = wgs84VersLaea({ lat: 50, lon: 5 });
    expect(p.x).toBeCloseTo(3_962_799.45, 1);
    expect(p.y).toBeCloseTo(2_999_718.85, 1);
  });

  it('LAEA : aller-retour', () => {
    const pt = { lat: 45.764, lon: 4.8357 };
    const back = laeaVersWgs84(wgs84VersLaea(pt));
    expect(back.lat).toBeCloseTo(pt.lat, 7);
    expect(back.lon).toBeCloseTo(pt.lon, 7);
  });

  it('identifiant de carreau au format INSEE, coin aligné sur 200 m', () => {
    const id = idCarreauDepuisWgs84({ lat: 45.764, lon: 4.8357 });
    expect(id).toMatch(/^CRS3035RES200mN\d+E\d+$/);
    const [, n, e] = /N(\d+)E(\d+)/.exec(id)!;
    expect(Number(n) % 200).toBe(0);
    expect(Number(e) % 200).toBe(0);
    const poly = polygoneCarreau(id)!;
    expect(poly).toHaveLength(5);
    expect(poly[0]).toEqual(poly[4]);
  });
});

describe('Normalisation des DPE', () => {
  it('classe les énergies de chauffage', () => {
    expect(classerEnergie('Fioul domestique')).toBe('FIOUL');
    expect(classerEnergie('Gaz naturel')).toBe('GAZ');
    expect(classerEnergie('GPL')).toBe('GPL');
    expect(classerEnergie('Propane')).toBe('GPL');
    expect(classerEnergie('Électricité')).toBe('ELECTRICITE');
    expect(classerEnergie('Bois – Bûches')).toBe('BOIS');
    expect(classerEnergie('Réseau de Chauffage urbain')).toBe('RESEAU');
    expect(classerEnergie('')).toBe('INCONNUE');
  });

  it('lit les coordonnées Lambert 93 de la BAN et en déduit le carreau', () => {
    const l = normaliserDpe({
      numero_dpe: 'X',
      type_batiment: 'maison',
      etiquette_dpe: 'g',
      type_energie_principale_chauffage: 'Fioul domestique',
      coordonnee_cartographique_x_ban: 842_000,
      coordonnee_cartographique_y_ban: 6_519_000,
      identifiant_ban: '69123_1234_00012',
    });
    expect(l.estMaison).toBe(true);
    expect(l.etiquette).toBe('G');
    expect(l.position!.lat).toBeGreaterThan(45);
    expect(l.idCarreau).toMatch(/^CRS3035RES200m/);
    expect(l.cleAdresse).toBe('69123_1234_00012');
  });

  it('se rabat sur _geopoint sans coordonnées BAN', () => {
    const l = normaliserDpe({ _geopoint: '45.75,4.85' });
    expect(l.position).toEqual({ lat: 45.75, lon: 4.85 });
  });

  it('garde le DPE le plus récent : une maison passée à la PAC sort de la cible', () => {
    const base = { type_batiment: 'maison', identifiant_ban: 'A1', _geopoint: '45.75,4.85' };
    const ancien = normaliserDpe({ ...base, date_etablissement_dpe: '2022-01-10', etiquette_dpe: 'G', type_energie_principale_chauffage: 'Fioul domestique' });
    const recent = normaliserDpe({ ...base, date_etablissement_dpe: '2025-06-02', etiquette_dpe: 'C', type_energie_principale_chauffage: 'Électricité' });
    const uniques = dernierDpeParAdresse([ancien, recent]);
    expect(uniques).toHaveLength(1);
    expect(uniques[0]!.energie).toBe('ELECTRICITE');
  });
});

describe('Filosofi', () => {
  it('calcule niveau de vie moyen et parts de ménages', () => {
    const c = carreauDepuisLigne({ idcar_200m: 'CRS3035RES200mN1N', ind: '100', men: '40', ind_snv: '1800000', men_pauv: '10', men_prop: '30', men_mais: '36', i_est_200: '0' })!;
    expect(c.niveauVieMoyen).toBe(18_000);
    expect(c.partMenagesPauvres).toBe(0.25);
    expect(c.partProprietaires).toBe(0.75);
    expect(c.partMaisons).toBe(0.9);
    expect(c.estime).toBe(false);
  });

  it('refuse un carreau sans ménage', () => {
    expect(carreauDepuisLigne({ idcar_200m: 'X', ind: '0', men: '0' })).toBeNull();
  });
});

// --------------------------------------------------- Jeu de test du ciblage

function maison(i: number, rue: string, insee: string, lat: number, energie: string, etiquette: string, date = '2024-01-01') {
  return normaliserDpe({
    numero_dpe: `D${i}`,
    date_etablissement_dpe: date,
    type_batiment: 'maison',
    etiquette_dpe: etiquette,
    type_energie_principale_chauffage: energie,
    adresse_ban: `${i} ${rue}`,
    nom_rue_ban: rue,
    code_insee_ban: insee,
    code_postal_ban: '69000',
    nom_commune_ban: `Commune ${insee}`,
    identifiant_ban: `${insee}_${rue}_${i}`,
    _geopoint: `${lat},4.85`,
  });
}

function carreauPour(lat: number, niveauVie: number, partProp: number): Carreau {
  return {
    id: idCarreauDepuisWgs84({ lat, lon: 4.85 }),
    individus: 100,
    menages: 40,
    niveauVieMoyen: niveauVie,
    partMenagesPauvres: niveauVie < 18_000 ? 0.3 : 0.05,
    partProprietaires: partProp,
    partMaisons: 0.9,
    estime: false,
  };
}

describe('Ciblage', () => {
  const LAT_MODESTE = 45.75;
  const LAT_AISE = 45.8;
  const LAT_LOCATAIRES = 45.85;
  const dpe = [
    ...[1, 2, 3, 4].map((i) => maison(i, 'Rue des Lilas', '69001', LAT_MODESTE, 'Fioul domestique', 'G')),
    ...[5, 6, 7].map((i) => maison(i, 'Avenue des Chênes', '69002', LAT_AISE, 'Gaz naturel', 'E')),
    ...[8, 9, 10].map((i) => maison(i, 'Rue du Port', '69003', LAT_LOCATAIRES, 'Fioul domestique', 'G')),
    maison(11, 'Impasse Seule', '69001', LAT_MODESTE, 'Fioul domestique', 'F'),
    maison(12, 'Rue des Lilas', '69001', LAT_MODESTE, 'Électricité', 'G'), // hors énergie cible
    maison(13, 'Rue des Lilas', '69001', LAT_MODESTE, 'Fioul domestique', 'C'), // hors étiquette
  ];
  const carreaux = new Map<string, Carreau>(
    [carreauPour(LAT_MODESTE, 15_500, 0.8), carreauPour(LAT_AISE, 32_000, 0.85), carreauPour(LAT_LOCATAIRES, 14_000, 0.1)].map((c) => [c.id, c]),
  );
  const res = cibler(dpe, carreaux);

  it('ne retient que les maisons fossiles mal classées', () => {
    expect(res.statistiques.logementsCibles).toBe(11);
    expect(res.logements.every((l) => ['FIOUL', 'GAZ'].includes(l.energie))).toBe(true);
  });

  it('exclut les carreaux à faible part de propriétaires', () => {
    expect(res.statistiques.exclusProprietaires).toBe(3);
    expect(res.zones.find((z) => z.rue === 'Rue du Port')).toBeUndefined();
  });

  it('classe la rue modeste au fioul devant la rue aisée au gaz', () => {
    expect(res.zones.map((z) => z.rue)).toEqual(['Rue des Lilas', 'Avenue des Chênes']);
    const lilas = res.zones[0]!;
    expect(lilas.logements).toBe(4);
    expect(lilas.fioul).toBe(4);
    expect(lilas.etiquetteG).toBe(4);
    expect(lilas.niveauVieMoyen).toBe(15_500);
    expect(lilas.scoreMoyen).toBeGreaterThan(res.zones[1]!.scoreMoyen);
  });

  it('écarte les rues sous le seuil de maisons cibles', () => {
    expect(res.zones.find((z) => z.rue === 'Impasse Seule')).toBeUndefined();
  });

  it('ne présume jamais un revenu modeste sans carreau', () => {
    const seul = cibler([maison(99, 'Rue X', '69009', 46.5, 'Fioul domestique', 'G')], new Map(), { ...PARAMETRES_DEFAUT, logementsMinParRue: 1 });
    expect(seul.statistiques.sansCarreau).toBe(1);
    // énergie (35) + étiquette (15) uniquement = 50 / 100
    expect(seul.logements[0]!.score).toBe(50);
  });

  it('code de zone stable et indépendant de la casse et des accents', () => {
    expect(codeZone('69001', 'Rue des Lilas')).toBe(codeZone('69001', 'RUE DES LILAS'));
    expect(codeZone('69001', 'Rue des Lilas')).not.toBe(codeZone('69002', 'Rue des Lilas'));
    expect(codeZone('69001', 'Rue des Lilas')).toMatch(/^Z69001-[0-9A-Z]{6}$/);
  });
});

describe('Bilan de campagne', () => {
  it('calcule les taux de réponse par zone et par tranche de score', () => {
    const b = bilanCampagne(
      [{ codeZone: 'A', scoreMoyen: 85, envois: 100 }, { codeZone: 'B', scoreMoyen: 42, envois: 100 }],
      [
        { codeZone: 'A', statut: 'REPONSE' },
        { codeZone: 'A', statut: 'SIGNE' },
        { codeZone: 'A', statut: 'QUALIFIE' },
        { codeZone: 'B', statut: 'REPONSE' },
        { codeZone: 'INCONNU', statut: 'REPONSE' },
      ],
    );
    expect(b.parZone[0]).toMatchObject({ codeZone: 'A', reponses: 3, qualifies: 2, signatures: 1, tauxReponse: 0.03 });
    expect(b.parTranche.map((t) => t.tranche)).toEqual(['80-90', '40-50']);
  });
});

describe('CSV', () => {
  it('détecte le séparateur et gère les guillemets', () => {
    expect(detecterSeparateur('a;b;c')).toBe(';');
    expect(detecterSeparateur('a,b,c')).toBe(',');
    expect(decouperLigne('1,"Rue ""Haute"", bis",3', ',')).toEqual(['1', 'Rue "Haute", bis', '3']);
  });

  it('écrit un CSV compatible Excel français', () => {
    const csv = versCsv([{ a: 'x;y', b: 2 }], ['a', 'b']);
    expect(csv.startsWith('﻿a;b\r\n"x;y";2')).toBe(true);
  });
});

// ------------------------------------------------ Simulateur d'éligibilité
import { evaluerSimulateur } from '@/lib/prospection/eligibilite';
import { incomeThresholdScheme } from './fixtures';
import { eur } from '@/lib/money';

describe('Simulateur d’éligibilité', () => {
  const plafonds = incomeThresholdScheme.thresholds!;
  const base = { peopleCount: 2, ileDeFrance: false, proprietaireOccupant: true, maison: true, chauffage: 'CHAUDIERE_FIOUL' as const };

  it('foyer Bleu hors IDF au fioul : cible (plafond 25 393 € à 2 personnes)', () => {
    expect(evaluerSimulateur({ ...base, rfrCents: eur(25_393) }, plafonds)).toMatchObject({ verdict: 'CIBLE', profil: 'BLEU' });
  });

  it('foyer Jaune : cible', () => {
    expect(evaluerSimulateur({ ...base, rfrCents: eur(32_553) }, plafonds)).toMatchObject({ verdict: 'CIBLE', profil: 'JAUNE' });
  });

  it('au-dessus du plafond Jaune : hors cible', () => {
    expect(evaluerSimulateur({ ...base, rfrCents: eur(32_554) }, plafonds)).toMatchObject({ verdict: 'HORS_CIBLE', profil: 'VIOLET' });
  });

  it('Île-de-France : plafonds franciliens', () => {
    expect(evaluerSimulateur({ ...base, ileDeFrance: true, rfrCents: eur(35_270) }, plafonds).profil).toBe('BLEU');
  });

  it('6 personnes : majoration par personne supplémentaire', () => {
    // 40 835 + 5 151 = 45 986 €
    expect(evaluerSimulateur({ ...base, peopleCount: 6, rfrCents: eur(45_986) }, plafonds).profil).toBe('BLEU');
    expect(evaluerSimulateur({ ...base, peopleCount: 6, rfrCents: eur(45_987) }, plafonds).profil).toBe('JAUNE');
  });

  it('locataire ou appartement : hors cible, avec la raison', () => {
    const r = evaluerSimulateur({ ...base, proprietaireOccupant: false, maison: false, rfrCents: eur(10_000) }, plafonds);
    expect(r.verdict).toBe('HORS_CIBLE');
    expect(r.raisons).toHaveLength(2);
  });

  it('chauffage électrique modeste : à étudier, pas de promesse', () => {
    expect(evaluerSimulateur({ ...base, chauffage: 'ELECTRIQUE', rfrCents: eur(10_000) }, plafonds).verdict).toBe('A_ETUDIER');
  });

  it('GPL / propane et charbon comptent comme fossiles (CIBLE, comme fioul et gaz)', () => {
    for (const chauffage of ['CHAUDIERE_FIOUL', 'CHAUDIERE_GAZ', 'CHAUDIERE_GPL', 'CHAUDIERE_CHARBON'] as const) {
      expect(evaluerSimulateur({ ...base, chauffage, rfrCents: eur(10_000) }, plafonds).verdict, chauffage).toBe('CIBLE');
    }
    expect(evaluerSimulateur({ ...base, chauffage: 'CHAUDIERE_BOIS', rfrCents: eur(10_000) }, plafonds).verdict).toBe('A_ETUDIER');
  });

  it('sans barème : à étudier, jamais « éligible »', () => {
    expect(evaluerSimulateur({ ...base, rfrCents: eur(10_000) }, []).verdict).toBe('A_ETUDIER');
  });
});
