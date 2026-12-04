import { describe, expect, it } from 'vitest';
import {
  CLES_PARAMETRES,
  SaisieInvalide,
  arrondiDizaineEurosCents,
  estimerCoutChauffage,
  lireDecimal,
  lireParametresCoutChauffage,
  messageEcart,
  prixEnMicroEuros,
  type ParametresCoutChauffage,
} from '@/lib/prospection/cout-chauffage';

// VALEURS D'ESSAI ARBITRAIRES, choisies rondes pour vérifier l'arithmétique.
// Ce ne sont NI des prix réels NI des coefficients réglementaires.
const ESSAI: Record<string, string> = {
  [CLES_PARAMETRES.prixFioulEurL]: '1',
  [CLES_PARAMETRES.prixGazEurKwh]: '0,1',
  [CLES_PARAMETRES.prixGplEurKg]: '2',
  [CLES_PARAMETRES.prixElecEurKwh]: '0,2',
  [CLES_PARAMETRES.pciFioulKwhL]: '10',
  [CLES_PARAMETRES.pciGazKwhM3]: '10',
  [CLES_PARAMETRES.pciGplKwhKg]: '12',
  [CLES_PARAMETRES.rendementFioul]: '0,8',
  [CLES_PARAMETRES.rendementGaz]: '0,9',
  [CLES_PARAMETRES.rendementGpl]: '0,9',
  [CLES_PARAMETRES.scopPac]: '4',
  [CLES_PARAMETRES.sourcePrix]: 'Valeurs d’essai',
};

function parametres(valeurs = ESSAI): ParametresCoutChauffage {
  const l = lireParametresCoutChauffage(new Map(Object.entries(valeurs)));
  if (!l.complet) throw new Error(`incomplet : ${l.manquants.join(', ')}`);
  return l.parametres;
}

describe('lecture des paramètres', () => {
  it('signale chaque paramètre manquant ou invalide', () => {
    const vide = lireParametresCoutChauffage(new Map());
    expect(vide.complet).toBe(false);
    if (!vide.complet) expect(vide.manquants).toHaveLength(Object.keys(CLES_PARAMETRES).length);

    const sansScop = lireParametresCoutChauffage(new Map(Object.entries({ ...ESSAI, [CLES_PARAMETRES.scopPac]: '' })));
    expect(sansScop).toEqual({ complet: false, manquants: [CLES_PARAMETRES.scopPac] });

    const rendementAberrant = lireParametresCoutChauffage(
      new Map(Object.entries({ ...ESSAI, [CLES_PARAMETRES.rendementFioul]: '85' })),
    );
    expect(rendementAberrant.complet).toBe(false);
  });

  it('lit les décimaux et les prix sans flottant', () => {
    expect(lireDecimal('0,85')).toBe(0.85);
    expect(lireDecimal('abc')).toBeNull();
    expect(prixEnMicroEuros('1,2345')).toBe(1_234_500);
    expect(prixEnMicroEuros('0.1952')).toBe(195_200);
    expect(prixEnMicroEuros('')).toBeNull();
    expect(parametres().prixMicroEuros.ELECTRIQUE).toBe(200_000);
  });
});

describe('estimerCoutChauffage', () => {
  const p = parametres();

  it('fioul en litres', () => {
    const r = estimerCoutChauffage({ energie: 'FIOUL', saisie: { mode: 'QUANTITE', quantite: 1000 }, surfaceM2: 100 }, p);
    expect(r.coutActuelCents).toBe(100_000); // 1000 L × 1 €
    expect(r.energieAcheteeKwh).toBe(10_000);
    expect(r.besoinUtileKwh).toBe(8_000);
    expect(r.electricitePacKwh).toBe(2_000);
    expect(r.coutPacCents).toBe(40_000); // 2000 kWh × 0,20 €
    expect(r.ecartCents).toBe(60_000);
    expect(r.kwhParM2).toBe(100);
  });

  it('gaz : relevé en m³, facturé au kWh', () => {
    const r = estimerCoutChauffage({ energie: 'GAZ', saisie: { mode: 'QUANTITE', quantite: 1000 }, surfaceM2: 120 }, p);
    expect(r.coutActuelCents).toBe(100_000); // 10 000 kWh × 0,10 €
    expect(r.coutPacCents).toBe(Math.round((10_000 * 0.9 / 4) * 20)); // 2250 kWh × 0,20 € = 450 €
  });

  it('à partir du montant de la facture', () => {
    const r = estimerCoutChauffage({ energie: 'GPL', saisie: { mode: 'FACTURE', factureCents: 240_000 }, surfaceM2: 90 }, p);
    expect(r.quantite).toBe(1200); // 2400 € ÷ 2 €/kg
    expect(r.energieAcheteeKwh).toBe(14_400);
    expect(r.coutActuelCents).toBe(240_000);
    expect(r.coutPacCents).toBe(64_800); // 14 400 × 0,9 ÷ 4 = 3240 kWh × 0,20 €

    const g = estimerCoutChauffage({ energie: 'GAZ', saisie: { mode: 'FACTURE', factureCents: 100_000 }, surfaceM2: 90 }, p);
    expect(g.quantite).toBe(1000);
  });

  it('électricité directe : rendement 1, l’écart vient du seul SCOP', () => {
    const r = estimerCoutChauffage({ energie: 'ELECTRIQUE', saisie: { mode: 'QUANTITE', quantite: 8000 }, surfaceM2: 80 }, p);
    expect(r.coutActuelCents).toBe(160_000);
    expect(r.coutPacCents).toBe(40_000);
  });

  it('renvoie des centimes entiers', () => {
    const r = estimerCoutChauffage({ energie: 'FIOUL', saisie: { mode: 'QUANTITE', quantite: 1234.5 }, surfaceM2: 97 }, parametres({ ...ESSAI, [CLES_PARAMETRES.prixFioulEurL]: '1,2345' }));
    expect(Number.isInteger(r.coutActuelCents)).toBe(true);
    expect(Number.isInteger(r.coutPacCents)).toBe(true);
    expect(r.coutActuelCents).toBe(152_399); // 1234,5 × 1,2345 = 1523,99 €
  });

  it('refuse les saisies invalides', () => {
    expect(() => estimerCoutChauffage({ energie: 'FIOUL', saisie: { mode: 'QUANTITE', quantite: 0 }, surfaceM2: 100 }, p)).toThrow(SaisieInvalide);
    expect(() => estimerCoutChauffage({ energie: 'FIOUL', saisie: { mode: 'QUANTITE', quantite: 10 }, surfaceM2: 0 }, p)).toThrow(SaisieInvalide);
    expect(() => estimerCoutChauffage({ energie: 'FIOUL', saisie: { mode: 'FACTURE', factureCents: 10.5 }, surfaceM2: 100 }, p)).toThrow(SaisieInvalide);
  });
});

describe('message d’écart du widget (après arrondi)', () => {
  it('un écart qui s’arrondit à 0 € donne « coûts comparables »', () => {
    expect(messageEcart(0)).toEqual({ type: 'COMPARABLE' });
    expect(messageEcart(499)).toEqual({ type: 'COMPARABLE' }); // 4,99 € → 0 €
    expect(messageEcart(-499)).toEqual({ type: 'COMPARABLE' });
    expect(arrondiDizaineEurosCents(-499)).toBe(0);
    expect(Object.is(arrondiDizaineEurosCents(-499), -0)).toBe(false);
  });

  it('économie ou surcoût au-delà de l’arrondi', () => {
    expect(messageEcart(500)).toEqual({ type: 'ECONOMIE', ecartArrondiCents: 1000 });
    expect(messageEcart(123_456)).toEqual({ type: 'ECONOMIE', ecartArrondiCents: 123_000 });
    expect(messageEcart(-501)).toEqual({ type: 'SURCOUT' });
  });
});
