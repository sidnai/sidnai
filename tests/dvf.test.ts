import { describe, expect, it } from 'vitest';
import { dernierDpeParAdresse, normaliserDpe } from '@/lib/prospection/ciblage';
import {
  PARAMETRES_ACHETEURS,
  ajouterMois,
  anneesFenetre,
  avecNumero,
  ciblerAcheteurs,
  cleRapprochement,
  codeQrAcheteurs,
  distanceMetres,
  dpeDansFenetre,
  estCodeAcheteurs,
  estDpeCible,
  indexerDpe,
  normaliserNumero,
  normaliserVente,
  normaliserVoie,
  rapprocher,
  rapprocherDetail,
  recenceVente,
  scorerAcheteur,
  venteDansFenetre,
  type DpeAdresse,
  type VenteDvf,
} from '@/lib/prospection/dvf';

const REF = '2026-12-04';

function ligneDvf(p: Partial<Record<string, string>> = {}): Record<string, string> {
  return {
    id_mutation: '2025-1',
    date_mutation: '2025-06-10',
    nature_mutation: 'Vente',
    valeur_fonciere: '119500.50',
    adresse_numero: '12',
    adresse_suffixe: '',
    adresse_nom_voie: 'RUE DE LA PAIX',
    code_postal: '23000',
    code_commune: '23096',
    nom_commune: 'Guéret',
    code_departement: '23',
    type_local: 'Maison',
    longitude: '1.8700',
    latitude: '46.1700',
    ...p,
  } as Record<string, string>;
}

function vente(p: Partial<Record<string, string>> = {}): VenteDvf {
  const v = normaliserVente(ligneDvf(p));
  if (!v) throw new Error('vente invalide');
  return v;
}

function dpe(p: Record<string, unknown> = {}): DpeAdresse {
  const raw = {
    numero_dpe: 'D1',
    date_etablissement_dpe: '2025-04-01',
    etiquette_dpe: 'F',
    type_batiment: 'maison',
    type_energie_principale_chauffage: 'Fioul domestique',
    adresse_ban: '12 Rue de la Paix 23000 Guéret',
    numero_voie_ban: '12',
    nom_rue_ban: 'Rue de la Paix',
    code_postal_ban: '23000',
    nom_commune_ban: 'Guéret',
    code_insee_ban: '23096',
    identifiant_ban: '23096_0001_00012',
    _geopoint: '46.1701,1.8701',
    ...p,
  };
  return avecNumero(normaliserDpe(raw), raw.numero_voie_ban);
}

describe('Canal 2 — normalisation DVF', () => {
  it('garde une vente de maison et convertit la valeur foncière en centimes', () => {
    const v = vente();
    expect(v.dateMutation).toBe('2025-06-10');
    expect(v.valeurFonciereCentimes).toBe(11_950_050);
    expect(v.position).toEqual({ lat: 46.17, lon: 1.87 });
  });

  it('écarte les appartements, dépendances, échanges, VEFA et lignes sans local', () => {
    expect(normaliserVente(ligneDvf({ type_local: 'Appartement' }))).toBeNull();
    expect(normaliserVente(ligneDvf({ type_local: 'Dépendance' }))).toBeNull();
    expect(normaliserVente(ligneDvf({ type_local: '' }))).toBeNull();
    expect(normaliserVente(ligneDvf({ nature_mutation: 'Echange' }))).toBeNull();
    expect(normaliserVente(ligneDvf({ nature_mutation: "Vente en l'état futur d'achèvement" }))).toBeNull();
  });

  it('numéro et indice : B/bis, T/ter, Q/quater, lettre', () => {
    expect(normaliserNumero('12', 'B')).toBe('12b');
    expect(normaliserNumero('1bis')).toBe('1b');
    expect(normaliserNumero('2 Bis')).toBe('2b');
    expect(normaliserNumero('3', 'T')).toBe('3t');
    expect(normaliserNumero('003')).toBe('3');
    expect(normaliserNumero('4', 'A')).toBe('4a');
    expect(normaliserNumero('')).toBe('');
  });

  it('voie : type FANTOIR développé, abréviations et articles ignorés', () => {
    expect(normaliserVoie('AV DU GAL DE GAULLE')).toBe(normaliserVoie('Avenue du Général de Gaulle'));
    expect(normaliserVoie('RTE DE LIMOGES')).toBe('route limoges');
    expect(normaliserVoie("IMP DE L EGLISE")).toBe(normaliserVoie("Impasse de l'Église"));
    expect(normaliserVoie('ALL DES PINS')).toBe(normaliserVoie('Allée des Pins'));
    expect(normaliserVoie('LA GANNERAIS')).toBe('gannerais');
    // un mot seul n'est pas pris pour un type de voie
    expect(normaliserVoie('PL')).toBe('pl');
  });

  it('clé de rapprochement : null s’il manque numéro, voie ou code postal valide', () => {
    expect(cleRapprochement('12', 'RUE DE LA PAIX', '23000')).toBe('12|rue paix|23000');
    expect(cleRapprochement('', 'RUE DE LA PAIX', '23000')).toBeNull();
    expect(cleRapprochement('12', '', '23000')).toBeNull();
    expect(cleRapprochement('12', 'RUE', '230')).toBeNull();
  });
});

describe('Canal 2 — rapprochement vente ↔ DPE', () => {
  it('par adresse normalisée (DVF abrégé en majuscules, DPE en libellé BAN)', () => {
    const idx = indexerDpe([dpe({ nom_rue_ban: 'Avenue du Général de Gaulle', adresse_ban: '12 Avenue du Général de Gaulle 23000 Guéret' })]);
    const r = rapprocher(vente({ adresse_nom_voie: 'AV DU GAL DE GAULLE' }), idx);
    expect(r?.mode).toBe('ADRESSE');
  });

  it('indice bis pris en compte : 12 B ne se rapproche pas de 12', () => {
    const idx = indexerDpe([dpe({ _geopoint: '46.3,1.5' })]);
    expect(rapprocher(vente({ adresse_suffixe: 'B' }), idx)).toBeNull();
    const idxBis = indexerDpe([dpe({ numero_voie_ban: '12bis' })]);
    expect(rapprocher(vente({ adresse_suffixe: 'B' }), idxBis)?.mode).toBe('ADRESSE');
  });

  it('à défaut, point DVF à moins de 30 m du point BAN et même numéro', () => {
    // voie libellée différemment, points distants d'environ 14 m
    const d = dpe({ nom_rue_ban: 'Le Bourg', _geopoint: '46.1701,1.8701' });
    const idx = indexerDpe([d]);
    const r = rapprocher(vente(), idx);
    expect(r?.mode).toBe('GEO');
    expect(r!.distanceM!).toBeLessThan(30);
  });

  it('pas de rapprochement géographique au-delà de 30 m ou si le numéro diffère', () => {
    const loin = indexerDpe([dpe({ nom_rue_ban: 'Le Bourg', _geopoint: '46.1705,1.8700' })]); // ≈ 56 m
    expect(rapprocher(vente(), loin)).toBeNull();
    const autreNumero = indexerDpe([dpe({ nom_rue_ban: 'Le Bourg', numero_voie_ban: '14', adresse_ban: '14 Le Bourg' })]);
    expect(rapprocher(vente(), autreNumero)).toBeNull();
    // sans numéro côté DVF : aucun rapprochement géographique
    expect(rapprocher(vente({ adresse_numero: '' }), indexerDpe([dpe({ nom_rue_ban: 'Le Bourg' })]))).toBeNull();
  });

  it('le plus proche l’emporte entre deux DPE candidats', () => {
    const a = dpe({ numero_dpe: 'A', identifiant_ban: 'a', nom_rue_ban: 'Le Bourg', _geopoint: '46.17015,1.8700' });
    const b = dpe({ numero_dpe: 'B', identifiant_ban: 'b', nom_rue_ban: 'Les Granges', _geopoint: '46.17005,1.8700' });
    expect(rapprocher(vente(), indexerDpe([a, b]))?.dpe.idDpe).toBe('B');
  });

  it('clé avec commune : deux communes du même code postal ne se confondent pas', () => {
    expect(cleRapprochement('12', 'RUE DE LA PAIX', '23000', '23096')).toBe('12|rue paix|23000|23096');
    // même numéro, voie et code postal dans une autre commune, à 5 km : rejeté
    const autre = dpe({ code_insee_ban: '23177', nom_commune_ban: 'Sainte-Feyre', _geopoint: '46.2150,1.8700', identifiant_ban: 'x' });
    const d = rapprocherDetail(vente(), indexerDpe([autre]));
    expect(d.rapprochement).toBeNull();
    expect(d.rejet).toBe('COMMUNE');
    // sans point connu côté DPE, une autre commune n'est jamais acceptée
    const sansPoint = dpe({ code_insee_ban: '23177', _geopoint: '', identifiant_ban: 'y' });
    expect(rapprocherDetail(vente(), indexerDpe([sansPoint]))).toEqual({ rapprochement: null, rejet: 'COMMUNE' });
  });

  it('les deux DPE homonymes de communes voisines restent indexés, la bonne commune l’emporte', () => {
    const ici = dpe({ numero_dpe: 'ICI', identifiant_ban: 'ici', date_etablissement_dpe: '2025-01-01' });
    const ailleurs = dpe({ numero_dpe: 'AILLEURS', identifiant_ban: 'ailleurs', code_insee_ban: '23177', _geopoint: '46.1702,1.8702' });
    const idx = indexerDpe([ici, ailleurs]);
    expect(idx.parCle.size).toBe(2);
    expect(rapprocher(vente(), idx)?.dpe.idDpe).toBe('ICI');
  });

  it('commune nouvelle : codes différents mais points à moins de 200 m → accepté', () => {
    const fusion = dpe({ code_insee_ban: '23999', _geopoint: '46.1710,1.8700' }); // ≈ 111 m
    const r = rapprocher(vente(), indexerDpe([fusion]));
    expect(r?.mode).toBe('ADRESSE');
    expect(r!.distanceM!).toBeLessThan(200);
  });

  it('même commune mais points à plus de 200 m : rapprochement par adresse rejeté', () => {
    const loin = dpe({ _geopoint: '46.1730,1.8700' }); // ≈ 334 m
    const d = rapprocherDetail(vente(), indexerDpe([loin]));
    expect(d.rapprochement).toBeNull();
    expect(d.rejet).toBe('DISTANCE');
    // un point inconnu d'un côté, même commune : accepté (distance inconnue)
    expect(rapprocher(vente({ latitude: '', longitude: '' }), indexerDpe([loin]))?.mode).toBe('ADRESSE');
    // les refus sont comptés dans les statistiques
    const res = ciblerAcheteurs([vente()], indexerDpe([loin]), REF);
    expect(res.statistiques.rejeteesDistance).toBe(1);
    expect(res.statistiques.rapprocheesAdresse).toBe(0);
  });

  it('distance : 0,001° de latitude ≈ 111 m', () => {
    expect(distanceMetres({ lat: 46, lon: 2 }, { lat: 46.001, lon: 2 })).toBeCloseTo(111.2, 0);
  });
});

describe('Canal 2 — fenêtres de dates', () => {
  it('ajout de mois borné à la fin du mois', () => {
    expect(ajouterMois('2025-03-31', -1)).toBe('2025-02-28');
    expect(ajouterMois('2024-12-15', 3)).toBe('2025-03-15');
    expect(ajouterMois('2026-12-04', -24)).toBe('2024-12-04');
  });

  it('vente dans les N derniers mois (borne basse exclue, référence incluse)', () => {
    expect(venteDansFenetre('2024-12-05', REF, 24)).toBe(true);
    expect(venteDansFenetre('2024-12-04', REF, 24)).toBe(false);
    expect(venteDansFenetre('2026-12-04', REF, 24)).toBe(true);
    expect(venteDansFenetre('2026-12-05', REF, 24)).toBe(false);
    expect(venteDansFenetre('2025-06-10', REF, 12)).toBe(false);
    expect(venteDansFenetre('', REF, 24)).toBe(false);
  });

  it('DPE entre 12 mois avant et 3 mois après la vente', () => {
    expect(dpeDansFenetre('2024-06-10', '2025-06-10', 12, 3)).toBe(true);
    expect(dpeDansFenetre('2024-06-09', '2025-06-10', 12, 3)).toBe(false);
    expect(dpeDansFenetre('2025-09-10', '2025-06-10', 12, 3)).toBe(true);
    expect(dpeDansFenetre('2025-09-11', '2025-06-10', 12, 3)).toBe(false);
    expect(dpeDansFenetre('', '2025-06-10', 12, 3)).toBe(false);
  });

  it('années DVF à télécharger', () => {
    expect(anneesFenetre(REF, 24)).toEqual([2024, 2025, 2026]);
    expect(anneesFenetre('2025-12-31', 12)).toEqual([2024, 2025]);
  });
});

describe('Canal 2 — filtres et sélection', () => {
  it('cible = maison, énergie fossile et étiquette E/F/G', () => {
    expect(estDpeCible(dpe())).toBe(true);
    expect(estDpeCible(dpe({ etiquette_dpe: 'D' }))).toBe(false);
    expect(estDpeCible(dpe({ type_energie_principale_chauffage: 'Électricité' }))).toBe(false);
    expect(estDpeCible(dpe({ type_energie_principale_chauffage: 'Bois – Bûches' }))).toBe(false);
    expect(estDpeCible(dpe({ type_energie_principale_chauffage: 'Gaz naturel', etiquette_dpe: 'E' }))).toBe(true);
    expect(estDpeCible(dpe({ type_batiment: 'appartement' }))).toBe(false);
  });

  it('le DPE le plus récent de l’adresse masque l’ancien (maison passée à la PAC)', () => {
    const ancien = dpe({ numero_dpe: 'ANCIEN', date_etablissement_dpe: '2025-03-01' });
    const recent = dpe({
      numero_dpe: 'RECENT',
      date_etablissement_dpe: '2025-08-01',
      type_energie_principale_chauffage: 'Électricité',
      etiquette_dpe: 'C',
    });
    const idx = indexerDpe(dernierDpeParAdresse([ancien, recent]) as DpeAdresse[]);
    const res = ciblerAcheteurs([vente()], idx, REF);
    expect(res.statistiques.dpeDansFenetre).toBe(1);
    expect(res.cibles).toHaveLength(0);
  });

  it('DPE hors fenêtre : rapproché mais pas retenu', () => {
    const idx = indexerDpe([dpe({ date_etablissement_dpe: '2023-01-01' })]);
    const res = ciblerAcheteurs([vente()], idx, REF);
    expect(res.statistiques.rapprocheesAdresse).toBe(1);
    expect(res.statistiques.dpeDansFenetre).toBe(0);
    expect(res.cibles).toHaveLength(0);
  });

  it('vente trop ancienne écartée ; double vente : la plus récente compte', () => {
    const idx = indexerDpe([dpe({ date_etablissement_dpe: '2025-10-01' })]);
    const res = ciblerAcheteurs(
      [vente({ date_mutation: '2023-05-01' }), vente({ date_mutation: '2025-02-01' }), vente({ date_mutation: '2025-09-01', id_mutation: '2' })],
      idx,
      REF,
    );
    expect(res.statistiques.ventesMaisons).toBe(3);
    expect(res.statistiques.ventesFenetre).toBe(1);
    expect(res.cibles).toHaveLength(1);
    expect(res.cibles[0]!.vente.dateMutation).toBe('2025-09-01');
  });

  it('les cibles sont triées par score décroissant', () => {
    const a = dpe({ numero_dpe: 'A', identifiant_ban: 'a', etiquette_dpe: 'E', type_energie_principale_chauffage: 'Gaz naturel' });
    const b = dpe({
      numero_dpe: 'B',
      identifiant_ban: 'b',
      numero_voie_ban: '14',
      adresse_ban: '14 Rue de la Paix 23000 Guéret',
      etiquette_dpe: 'G',
      _geopoint: '46.18,1.88',
    });
    const res = ciblerAcheteurs([vente(), vente({ adresse_numero: '14', latitude: '46.18', longitude: '1.88' })], indexerDpe([a, b]), REF);
    expect(res.cibles.map((c) => c.dpe.idDpe)).toEqual(['B', 'A']);
  });
});

describe('Canal 2 — score', () => {
  it('récence : 1 le jour de référence, 0 à N mois, 0 si la date manque', () => {
    expect(recenceVente(REF, REF, 24)).toBe(1);
    expect(recenceVente('2024-12-04', REF, 24)).toBe(0);
    expect(recenceVente('2025-12-04', REF, 24)).toBeCloseTo(0.5, 2);
    expect(recenceVente('', REF, 24)).toBe(0);
  });

  it('score 100 : fioul, G, vente du jour ; composantes manquantes à 0', () => {
    expect(scorerAcheteur({ energie: 'FIOUL', etiquette: 'G' }, REF, REF)).toBe(100);
    // fioul G vendu il y a 24 mois : 35 + 15 = 50
    expect(scorerAcheteur({ energie: 'FIOUL', etiquette: 'G' }, '2024-12-04', REF)).toBe(50);
    // gaz (0,7), E (0,6), sans date : 35×0,7 + 15×0,6 = 33,5
    expect(scorerAcheteur({ energie: 'GAZ', etiquette: 'E' }, '', REF)).toBe(33.5);
    expect(scorerAcheteur({ energie: 'INCONNUE', etiquette: null }, '', REF)).toBe(0);
  });

  it('poids nuls : score 0', () => {
    const p = { ...PARAMETRES_ACHETEURS, poids: { energie: 0, etiquette: 0, recence: 0 } };
    expect(scorerAcheteur({ energie: 'FIOUL', etiquette: 'G' }, REF, REF, p)).toBe(0);
  });

  it('code QR de vague du canal 2', () => {
    expect(codeQrAcheteurs('clx123')).toBe('DVF-clx123');
    expect(estCodeAcheteurs('DVF-clx123')).toBe(true);
    expect(estCodeAcheteurs('Z23096-ABC')).toBe(false);
    expect(/^[A-Z0-9-]{1,40}$/i.test(codeQrAcheteurs('c'.repeat(25)))).toBe(true);
  });
});
